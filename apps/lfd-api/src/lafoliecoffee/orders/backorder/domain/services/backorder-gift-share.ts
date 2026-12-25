import type { OrderGiftLine } from "../../../domain/value-objects/gift-line.js";
import { BackorderLine } from "../value-objects/backorder-line.js";

/** Le reste, séparé : ce que le client a payé, et la part offerte à part. */
export interface SharedRemainder {
  readonly paid: readonly BackorderLine[];
  /** Les pièces offertes qui restent dues ; `0` : aucune. */
  readonly offered: number;
}

/**
 * **La part offerte d'un reliquat** (`documentation/promotions/plan-une-seule-bouteille.md`,
 * § 3) : les payées sont parties d'abord, donc ce qui reste est offert à hauteur du
 * cadeau de l'origine, et payé au-delà. Sur 2 payées et 3 offertes, 1 partie : il
 * reste 1 payée et 3 offertes. Pur.
 *
 * Sans cadeau rangé à part, le reste ne change pas : une ligne marquée se reconnaît
 * sur la commande d'origine (`backorderReplayOf`).
 */
export function sharedRemainderOf(
  remainder: readonly BackorderLine[],
  gift: Pick<OrderGiftLine, "sku" | "quantity"> | null,
): SharedRemainder {
  const line = gift === null ? undefined : remainder.find((one) => one.sku === gift.sku);
  if (gift === null || line === undefined) {
    return { paid: remainder, offered: 0 };
  }
  const offered = Math.min(line.quantity, gift.quantity);
  const left = line.quantity - offered;
  return {
    offered,
    paid: remainder.flatMap((one) => {
      if (one !== line) {
        return [one];
      }
      // Sans les options dites par le coliseur : elles portaient sur tout le reste.
      // Celles de la ligne payée se déduisent de l'origine.
      return left === 0
        ? []
        : [BackorderLine.of({ sku: one.sku, quantity: left, saleUnit: one.saleUnit })];
    }),
  };
}
