import type { ShelfBook } from "../../../shelf/domain/shelf-book.js";
import { inScope } from "./count-lines.js";
import type { CountSnapshot } from "./count-state.js";

/**
 * Cet inventaire a-t-il cherché cet article **partout** dans l'emplacement,
 * depuis `since` ? C'est ce qui permet de fermer un écart de vente (§ 8) :
 * un comptage d'avant la vente ne dit rien d'elle.
 *
 * @param activeBinIds les adresses en service de l'emplacement.
 */
export function countCovers(
  state: CountSnapshot,
  sku: string,
  activeBinIds: readonly string[],
  book: ShelfBook,
  since: Date,
): boolean {
  const { scope } = state;
  const reachesAll =
    scope.kind === "bins"
      ? activeBinIds.every((binId) => scope.binIds.includes(binId))
      : inScope(scope, "", sku);
  const lines = state.lines.filter((line) => line.sku === sku);
  const recent = lines.every((line) => line.countedAt !== null && line.countedAt >= since);
  const elsewhere = book.shelves.some(
    (shelf) =>
      shelf.sku === sku &&
      book.balanceAt(shelf.binId, sku) !== 0 &&
      !lines.some((line) => line.binId === shelf.binId),
  );
  const looked = lines.length > 0 ? recent : state.openedAt >= since;
  return reachesAll && looked && !elsewhere;
}
