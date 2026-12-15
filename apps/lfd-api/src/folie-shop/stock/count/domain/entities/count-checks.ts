import type { ShelfBook } from "../../../shelf/domain/shelf-book.js";
import {
  CountAlreadyCorrectedError,
  CountNoLongerCoveredError,
  CountScansSetAsideError,
  MovedWhileCountedError,
  OwnCountApprovalError,
  UncountedLinesError,
} from "../errors/count-errors.js";
import { gapOf, type CountLine, type CountSnapshot } from "./count-state.js";

/**
 * Rien ne retient la fin : aucun code de côté, aucune ligne oubliée, aucune
 * étagère dont le solde a bougé pendant qu'on la comptait.
 *
 * @param missingIsAbsent l'équipe confirme que ce qui n'est pas compté n'y est pas.
 */
export function assertFinishable(state: CountSnapshot, missingIsAbsent: boolean): void {
  if (state.setAside.length > 0) {
    throw new CountScansSetAsideError(
      state.reference,
      state.setAside.map((scan) => scan.code),
    );
  }
  const uncounted = state.lines.filter((line) => line.counted === null);
  if (uncounted.length > 0 && !missingIsAbsent) {
    throw new UncountedLinesError(state.reference, uncounted.map(named));
  }
  const moved = state.lines.filter((line) => line.moved);
  if (moved.length > 0) {
    throw new MovedWhileCountedError(state.reference, moved.map(named));
  }
}

/**
 * Chaque écart s'applique encore au solde du moment : aucun autre inventaire
 * n'a corrigé l'étagère depuis qu'on l'a comptée — l'écart serait retiré deux
 * fois —, et il y reste de quoi le couvrir.
 */
export function assertStillApplies(state: CountSnapshot, book: ShelfBook): void {
  const gaps = state.lines.filter((line) => gapOf(line) !== 0);
  const corrected = gaps.filter(
    (line) => book.correctionsAt(line.binId, line.sku) !== line.corrections,
  );
  if (corrected.length > 0) {
    throw new CountAlreadyCorrectedError(state.reference, state.status, corrected.map(named));
  }
  const short = gaps.filter((line) => book.balanceAt(line.binId, line.sku) + gapOf(line) < 0);
  if (short.length > 0) {
    throw new CountNoLongerCoveredError(state.reference, state.status, short.map(named));
  }
}

/** Les quatre yeux (`plan-stock.md`, § 5.8) : qui a touché à l'inventaire ne l'approuve pas. */
export function assertOtherPerson(state: CountSnapshot, staffUserId: string): void {
  if (state.participants.some((participant) => participant.staffUserId === staffUserId)) {
    throw new OwnCountApprovalError(state.reference);
  }
}

function named({ sku, binCode }: CountLine): string {
  return `${sku} (${binCode})`;
}
