import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";

/** Un article partagé : ce que le client paie, et ce qu'une offre cadeau lui donne. */
export interface ArticleShare {
  readonly paid: number;
  readonly offered: number;
}

/** Une ligne de commande ou de bon, vue du partage. */
interface SharedLine {
  readonly sku: string;
  readonly quantity: number;
  readonly gift?: boolean;
}

/**
 * **La part offerte du livré** (`documentation/promotions/plan-une-seule-bouteille.md`,
 * U5) — pur. Un article payé ET offert a deux lignes, et le livré se dit par article :
 * `offered` dit combien de ses pièces sont offertes. Il ne se pose que sur ces
 * articles-là ; ailleurs, la ligne dit déjà tout.
 *
 * Rend le partage de chaque article à deux lignes. Une ligne à zéro compte : un bon
 * dont toutes les payées ont été remplacées reste partagé.
 */
export function mixedSharesOf(lines: readonly SharedLine[]): ReadonlyMap<string, ArticleShare> {
  const offered = new Set(lines.filter((line) => line.gift === true).map((line) => line.sku));
  const shares = new Map<string, ArticleShare>();
  for (const { sku, quantity, gift } of lines) {
    if (offered.has(sku) && lines.some((line) => line.sku === sku && line.gift !== true)) {
      const known = shares.get(sku) ?? { paid: 0, offered: 0 };
      shares.set(
        sku,
        gift === true
          ? { ...known, offered: known.offered + quantity }
          : { ...known, paid: known.paid + quantity },
      );
    }
  }
  return shares;
}

/**
 * Le livré, la part offerte dite sur chaque article partagé. Tue, les payées sont
 * servies d'abord : ce qui manque manque aux offertes.
 */
export function withOfferedShare(
  ordered: readonly SharedLine[],
  departing: readonly DepartingQuantity[],
): readonly DepartingQuantity[] {
  const shares = mixedSharesOf(ordered);
  return departing.map((line) => {
    const share = shares.get(line.sku);
    return share === undefined
      ? line
      : { ...line, offered: line.offered ?? Math.max(line.quantity - share.paid, 0) };
  });
}

/** Ce que ces lignes portent, article par article, dans l'ordre de leur première ligne. */
export function departedOf(lines: readonly SharedLine[]): readonly DepartingQuantity[] {
  const shares = mixedSharesOf(lines);
  const quantities = new Map<string, number>();
  for (const { sku, quantity } of lines) {
    quantities.set(sku, (quantities.get(sku) ?? 0) + quantity);
  }
  return [...quantities].map(([sku, quantity]) => {
    const share = shares.get(sku);
    return share === undefined ? { sku, quantity } : { sku, quantity, offered: share.offered };
  });
}

/**
 * **Le partage d'un livré corrigé, depuis celui du bon remis** : des pièces en moins
 * manquent aux offertes d'abord, des pièces en plus reviennent aux payées d'abord. Un
 * bon dont une payée a été remplacée garde ainsi ses offertes, au lieu de les
 * facturer.
 */
export function movedShareOf(
  onNote: ArticleShare,
  ordered: ArticleShare,
  quantity: number,
): ArticleShare {
  const change = quantity - onNote.paid - onNote.offered;
  if (change <= 0) {
    const offered = Math.max(onNote.offered + change, 0);
    return { paid: quantity - offered, offered };
  }
  const paid = Math.min(onNote.paid + change, Math.max(ordered.paid, onNote.paid));
  return { paid, offered: quantity - paid };
}

/** Le livré dit sur ce bon, partagé par {@link movedShareOf}. */
export function sharedOnNote(
  ordered: readonly SharedLine[],
  onNote: readonly SharedLine[],
  departing: readonly DepartingQuantity[],
): readonly DepartingQuantity[] {
  const orderShares = mixedSharesOf(ordered);
  const noteShares = mixedSharesOf(onNote);
  return departing.map((line) => {
    const wanted = orderShares.get(line.sku);
    const current = noteShares.get(line.sku);
    return line.offered !== undefined || wanted === undefined || current === undefined
      ? line
      : { ...line, offered: movedShareOf(current, wanted, line.quantity).offered };
  });
}

/** Le même livré, `taken` pièces retirées : les payées d'abord, puis les offertes. */
export function takenFrom(line: DepartingQuantity, taken: number): DepartingQuantity {
  const quantity = line.quantity - taken;
  return line.offered === undefined
    ? { sku: line.sku, quantity }
    : { sku: line.sku, quantity, offered: Math.min(line.offered, quantity) };
}

/**
 * Combien d'offertes `taken` pièces retirées de ce livré emportent, les payées
 * retirées d'abord ; un champ absent quand il n'y en a pas.
 */
export function offeredAmong(
  line: DepartingQuantity,
  taken: number,
): { readonly offered?: number } {
  const offered = (line.offered ?? 0) - (takenFrom(line, taken).offered ?? 0);
  return offered <= 0 ? {} : { offered };
}

/**
 * La part offerte de `taken` pièces remplacées : toutes, d'un article que la commande
 * n'a qu'offert ; sinon {@link offeredAmong}.
 */
export function replacedOfferedOf(
  ordered: readonly SharedLine[],
  line: DepartingQuantity,
  taken: number,
): { readonly offered?: number } {
  const own = ordered.filter((one) => one.sku === line.sku);
  return own.length > 0 && own.every((one) => one.gift === true)
    ? { offered: taken }
    : offeredAmong(line, taken);
}

/** Les pièces payées d'un livré : ce qu'un geste commercial peut porter. */
export function paidIn(line: Pick<DepartingQuantity, "quantity" | "offered">): number {
  return line.quantity - (line.offered ?? 0);
}

/**
 * Ce qui part de chaque ligne, dans l'ordre des lignes : la part offerte sur les
 * lignes offertes, le reste sur les autres.
 *
 * @returns `over` : un article dont le livré ne tient pas dans ses lignes, s'il y en a un.
 */
export function servedLinesOf(
  lines: readonly SharedLine[],
  departing: readonly DepartingQuantity[],
): { readonly quantities: readonly number[]; readonly over: string | null } {
  const shares = mixedSharesOf(lines);
  const left = new Map<string, number>();
  const keyOf = (line: SharedLine) =>
    line.gift === true && shares.has(line.sku) ? `offered:${line.sku}` : `paid:${line.sku}`;
  for (const line of withOfferedShare(lines, departing)) {
    const offered = shares.has(line.sku) ? (line.offered ?? 0) : 0;
    left.set(`paid:${line.sku}`, line.quantity - offered);
    left.set(`offered:${line.sku}`, offered);
  }
  const quantities = lines.map((line) => {
    const wanted = left.get(keyOf(line)) ?? 0;
    const quantity = Math.min(wanted, line.quantity);
    left.set(keyOf(line), wanted - quantity);
    return quantity;
  });
  const over = departing.find(
    ({ sku }) => (left.get(`paid:${sku}`) ?? 0) !== 0 || (left.get(`offered:${sku}`) ?? 0) !== 0,
  );
  return { quantities, over: over?.sku ?? null };
}
