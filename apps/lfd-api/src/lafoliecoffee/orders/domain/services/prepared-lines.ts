import { PreparedUnitMismatchError } from "../errors/order-gift-errors.js";

/** Une ligne telle que la préparation la compte. */
export interface PreparedArticle {
  readonly sku: string;
  readonly quantity: number;
  /** Absente : la lecture ne porte pas l'unité. */
  readonly saleUnit?: string | undefined;
}

/**
 * **Le préparé d'une commande : ce que le client paie, plus son cadeau**
 * (`documentation/promotions/plan-une-seule-bouteille.md`, U3) — UNE ligne par
 * article, celle que fabriquent, colisent, livrent et remettent les ateliers.
 *
 * Toute lecture des lignes choisit : `lines` seules sont le PAYÉ (argent, remises,
 * statistiques) ; passées ici avec le cadeau rangé à part, elles sont le PRÉPARÉ.
 * Un cadeau rangé parmi les lignes y est déjà : la commande passe telle quelle.
 *
 * La ligne payée garde tout ce qu'elle porte — options, marqueurs — et gagne les
 * pièces offertes. Un article seulement offert ferme la liste.
 *
 * @throws {PreparedUnitMismatchError} l'article offert est payé au poids : des
 *   grammes et des pièces ne s'additionnent pas. `Order.addGift` l'empêche.
 */
export function preparedLinesOf<T extends PreparedArticle>(
  paid: readonly T[],
  gift: NoInfer<T> | null,
): readonly T[] {
  if (gift === null) {
    return paid;
  }
  const shared = paid.findIndex((line) => line.sku === gift.sku);
  if (shared === -1) {
    return [...paid, gift];
  }
  return paid.map((line, index) => {
    if (index !== shared) {
      return line;
    }
    if (line.saleUnit === "weight") {
      throw new PreparedUnitMismatchError(line.sku);
    }
    return { ...line, quantity: line.quantity + gift.quantity };
  });
}

/**
 * Le préparé de lignes où le cadeau porte sa marque, comme les vues les servent : un
 * article payé et offert n'y fait plus qu'une ligne. Un article seulement offert reste
 * à sa place.
 *
 * @throws {PreparedUnitMismatchError}
 */
export function preparedOfMarkedLines<T extends PreparedArticle & { readonly gift?: boolean }>(
  lines: readonly T[],
): readonly T[] {
  const gift = lines.find((line) => line.gift === true);
  const paid = lines.filter((line) => line !== gift);
  return gift === undefined || !paid.some((line) => line.sku === gift.sku)
    ? lines
    : preparedLinesOf(paid, gift);
}
