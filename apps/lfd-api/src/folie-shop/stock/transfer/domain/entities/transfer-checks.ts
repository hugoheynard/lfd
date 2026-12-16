import {
  NothingArrivedError,
  NothingPickedError,
  PickMismatchError,
  TransferOverCountError,
  TransferScansSetAsideError,
} from "../errors/transfer-errors.js";
import {
  countedOf,
  pickedOf,
  unexpectedSkus,
  type ScanPhase,
  type TransferSnapshot,
} from "./transfer-state.js";

/** @throws {TransferScansSetAsideError} un code lu dans ce comptage n'a désigné aucun article. */
function assertNoneSetAside(state: TransferSnapshot, phase: ScanPhase): void {
  const codes = state.setAside.filter((scan) => scan.phase === phase).map((scan) => scan.code);
  if (codes.length > 0) {
    throw new TransferScansSetAsideError(state.reference, codes);
  }
}

/**
 * Le prélevé égale exactement la ligne, pour chaque SKU : la consommation
 * d'une réservation sort exactement ce qui est réservé (`plan-stock.md`,
 * § 5.4).
 *
 * @throws {TransferScansSetAsideError | NothingPickedError | PickMismatchError}
 */
export function assertPicked(state: TransferSnapshot): void {
  assertNoneSetAside(state, "picking");
  if (state.picks.every((pick) => pick.quantity === 0)) {
    throw new NothingPickedError(state.reference);
  }
  const expected = new Map(state.lines.map((line) => [line.sku, line.quantity]));
  for (const sku of [...expected.keys(), ...unexpectedSkus(state)]) {
    const [picked, asked] = [pickedOf(state, sku), expected.get(sku) ?? 0];
    if (picked !== asked) {
      throw new PickMismatchError(state.reference, sku, picked, asked);
    }
  }
}

/**
 * Le compté ne dépasse jamais l'expédié : rien n'entre qui ne soit au
 * transit.
 *
 * @param everythingLost l'équipe confirme qu'aucune pièce n'est arrivée.
 * @throws {TransferScansSetAsideError | TransferOverCountError | NothingArrivedError}
 */
export function assertCounted(state: TransferSnapshot, everythingLost: boolean): void {
  assertNoneSetAside(state, "arrival");
  const shipped = new Map(state.lines.map((line) => [line.sku, line.quantity]));
  const over = state.counts.find((count) => count.counted > (shipped.get(count.sku) ?? 0));
  if (over !== undefined) {
    throw new TransferOverCountError(
      state.reference,
      over.sku,
      over.counted,
      shipped.get(over.sku) ?? 0,
    );
  }
  const counted = state.lines.reduce((sum, line) => sum + countedOf(state, line.sku), 0);
  if ((counted === 0) !== everythingLost) {
    throw new NothingArrivedError(state.reference, counted);
  }
}
