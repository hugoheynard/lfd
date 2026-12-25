import { movedShareOf, type ArticleShare } from "./offered-share.js";
import type { ReviewNoteArticle } from "./review-note-articles.js";

/**
 * **Ce qui est payé d'un article de la revue** (`plan-une-seule-bouteille.md`, § 3) —
 * pur : ses montants ne comptent que ses pièces payées, par le partage même de la
 * correction.
 */

/** Le partage de l'article sur le bon ; tout est payé quand il n'est pas aussi offert. */
export function shareOnNote(line: ReviewNoteArticle): ArticleShare {
  const offered = line.offeredQuantity ?? 0;
  return { paid: line.quantity - offered, offered };
}

/** Le partage d'un livré corrigé ({@link movedShareOf}). */
export function deliveredShareOf(
  line: ReviewNoteArticle,
  orderedShares: ReadonlyMap<string, ArticleShare> | undefined,
  delivered: number,
): ArticleShare {
  const ordered = orderedShares?.get(line.sku);
  return line.offeredQuantity === undefined || ordered === undefined
    ? { paid: delivered, offered: 0 }
    : movedShareOf(shareOnNote(line), ordered, delivered);
}

/** Ce qui reste de payé une fois `replaced` pièces remplacées : les payées d'abord. */
export function paidAfter(share: ArticleShare, replaced: number): number {
  return share.paid - (share.offered === 0 ? replaced : Math.min(replaced, share.paid));
}
