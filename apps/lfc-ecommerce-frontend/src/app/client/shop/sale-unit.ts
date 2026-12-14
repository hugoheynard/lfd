import type { OrderSaleUnit, ShopItemView } from '@lfd/contracts';
import { lineTotalCents, saleQuantity, weightLabel, type SaleQuantity } from '@lfd/money';
import { optionChoicesField, type LineOptionChoice } from '@lfd/b2b-ui/line-options';

/**
 * **L'unité de vente d'un article, telle que la boutique la manie** (plan
 * `documentation/pricing/vente-au-poids.md`, P4).
 *
 * Le panier retient un entier par référence, comme toujours : des PIÈCES pour
 * un article à la pièce, des GRAMMES pour un article au poids. L'unité ne se
 * stocke pas — elle se lit à l'article, que le catalogue sert (`saleUnit`,
 * `weightStepGrams`, `weightMinGrams`). Le serveur reste juge : une quantité
 * hors du pas ou sous le minimum y est refusée, jamais corrigée ici en silence.
 */

/** Ce qu'il faut de l'article pour savoir comment il se compte. */
export type SaleTerms = Pick<
  ShopItemView,
  'saleUnit' | 'weightStepGrams' | 'weightMinGrams' | 'minQuantity' | 'orderMultiple'
>;

/**
 * Le multiple de commande de l'article pour qui regarde (« par 12 », plan
 * `documentation/catalogue/plan-multiple-de-commande.md`) — `null` sans
 * multiple, et toujours `null` au poids, qui a son pas en grammes.
 */
export function pieceMultipleOf(item: SaleTerms): number | null {
  if (isSoldByWeight(item)) {
    return null;
  }
  const multiple = item.orderMultiple ?? null;
  return multiple !== null && multiple > 1 ? multiple : null;
}

/**
 * Le minimum de pièces de l'article pour qui regarde (plan
 * `documentation/catalogue/plan-quantite-minimale.md`, Q4) — `null` sans
 * minimum, et toujours `null` au poids, qui a son `weightMinGrams`.
 */
export function pieceMinimumOf(item: SaleTerms): number | null {
  if (isSoldByWeight(item)) {
    return null;
  }
  const minimum = item.minQuantity ?? null;
  return minimum !== null && minimum > 1 ? minimum : null;
}

/** L'unité de l'article — absente du fil, c'est une pièce (une boutique d'avant P4). */
export function saleUnitOf(item: SaleTerms): OrderSaleUnit {
  return item.saleUnit ?? 'piece';
}

export function isSoldByWeight(item: SaleTerms): boolean {
  return saleUnitOf(item) === 'weight';
}

/**
 * Le pas d'un geste : une pièce (ou le multiple de commande de l'article), ou
 * le pas de l'article au poids.
 *
 * `null` = un article au poids sans pas — le serveur refuse toute quantité
 * (`orders.line.weight_without_step`) : aucun geste ne l'ajoute, plutôt qu'un
 * pas inventé.
 */
export function stepOf(item: SaleTerms): number | null {
  if (!isSoldByWeight(item)) {
    return pieceMultipleOf(item) ?? 1;
  }
  const step = item.weightStepGrams ?? null;
  return step !== null && step > 0 ? step : null;
}

/**
 * La plus petite quantité qu'on peut prendre : une pièce, ou le premier
 * multiple de commande qui atteint le minimum de pièces ; au poids, le premier multiple du pas qui atteint le
 * minimum (le pas lui-même sans minimum). Le « − » d'une ligne à cette
 * quantité la retire entière : rien ne se prend entre 1 et le minimum.
 */
export function firstQuantityOf(item: SaleTerms): number | null {
  const step = stepOf(item);
  if (step === null) {
    return null;
  }
  const minimum = Math.max(
    (isSoldByWeight(item) ? item.weightMinGrams : pieceMinimumOf(item)) ?? 0,
    step,
  );
  return Math.ceil(minimum / step) * step;
}

/** La quantité après un « + » : la première si rien n'est pris, sinon un pas de plus. */
export function nextQuantity(item: SaleTerms, current: number): number {
  const first = firstQuantityOf(item);
  const step = stepOf(item);
  if (first === null || step === null) {
    return current;
  }
  return current < first ? first : current + step;
}

/** La quantité après un « − » : un pas de moins, et zéro sous la première. */
export function previousQuantity(item: SaleTerms, current: number): number {
  const first = firstQuantityOf(item);
  const step = stepOf(item);
  if (first === null || step === null) {
    return Math.max(current - 1, 0);
  }
  const next = current - step;
  return next < first ? 0 : next;
}

/** La quantité dite : « 3 » pièces, ou « 500 g » / « 1,25 kg ». */
export function quantityLabel(quantity: number, unit: OrderSaleUnit | undefined): string {
  return unit === 'weight' ? weightLabel(quantity) : String(quantity);
}

/** La quantité d'une ligne, avec son unité — le seul argument d'un calcul de ligne. */
export function lineQuantityOf(quantity: number, unit: OrderSaleUnit | undefined): SaleQuantity {
  return saleQuantity(quantity, unit ?? 'piece');
}

/** Le total d'une ligne : `prix × pièces`, ou `prix au kilo × grammes / 1000`. */
export function lineTotalOf(
  unitMillicents: number,
  quantity: number,
  unit: OrderSaleUnit | undefined,
): number {
  return lineTotalCents(unitMillicents, lineQuantityOf(quantity, unit));
}

/**
 * La ligne telle qu'elle part au devis et à la passation : `saleUnit` n'est
 * écrit que pour le poids — absent, le serveur lit une pièce, ce que disaient
 * toutes les lignes d'avant.
 */
export function requestedLine(
  sku: string,
  quantity: number,
  item: SaleTerms,
  options?: readonly LineOptionChoice[],
): {
  readonly sku: string;
  readonly quantity: number;
  readonly saleUnit?: 'weight';
  readonly optionChoices?: LineOptionChoice[];
} {
  // Les options choisies (« dont 2 tranchés ») : absentes quand il n'y en a
  // pas, pour qu'une ligne sans option garde exactement sa forme d'avant.
  const chosen = optionChoicesField(options);
  return isSoldByWeight(item)
    ? { sku, quantity, saleUnit: 'weight', ...chosen }
    : { sku, quantity, ...chosen };
}

/**
 * **Les termes d'une ligne au panier** : l'unité FIGÉE à l'ajout quand le
 * panier la garde, sinon celle du catalogue (un panier d'avant, qui ne la
 * gardait pas). Le devis retire une ligne dont l'unité n'est plus celle de
 * l'article (`saisir-un-prix.md`, § 3) — on ne la recalcule
 * jamais ici, sans quoi « 3 » pièces partiraient en 3 g.
 */
export function lineTermsOf(frozen: OrderSaleUnit | undefined, item: SaleTerms | null): SaleTerms {
  return frozen === undefined ? (item ?? {}) : { saleUnit: frozen };
}

/**
 * **La quantité qu'un champ tapé pose** — la même arithmétique que « + » et
 * « − » ({@link firstQuantityOf}, {@link stepOf}), jamais une seconde.
 *
 * Vide, zéro ou négatif retire la ligne (rend `0`, comme le « − » sous la
 * première quantité). Sinon, la valeur monte au premier cran valide — le
 * minimum, puis un multiple du pas — et redescend au dernier cran sous le
 * plafond (`ceiling`, le reste du jour) s'il y en a un ; sous la première
 * quantité, le plafond ne laisse rien prendre. Un article au poids sans pas
 * n'admet rien : `0`.
 */
export function typedQuantity(
  item: SaleTerms,
  typed: number | null,
  ceiling: number | null = null,
): number {
  const first = firstQuantityOf(item);
  const step = stepOf(item);
  if (typed === null || !Number.isFinite(typed) || typed <= 0 || first === null || step === null) {
    return 0;
  }
  const up = typed <= first ? first : first + Math.ceil((typed - first) / step) * step;
  if (ceiling === null || up <= ceiling) {
    return up;
  }
  return ceiling < first ? 0 : first + Math.floor((ceiling - first) / step) * step;
}
