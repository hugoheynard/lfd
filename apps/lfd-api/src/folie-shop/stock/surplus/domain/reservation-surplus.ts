import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import type { StockPostingLine } from "../../ledger/domain/stock-posting-line.js";
import { NO_LOT } from "../../ledger/domain/stock-item-ref.js";
import type {
  StockReservation,
  StockReservationHolder,
} from "../../reservation/domain/entities/stock-reservation.js";
import type {
  ReservedBalance,
  StockReservationKey,
} from "../../reservation/domain/ports/reserved-stock.js";

/** Ce qu'un constat change au physique d'une ligne de solde, en pièces signées. */
export interface StockDelta extends StockReservationKey {
  readonly delta: number;
}

export function balanceKey({ locationId, itemRef, lotRef }: StockReservationKey): string {
  return `${itemRef}\u0000${lotRef}\u0000${locationId}`;
}

export function holderKey({ type, id }: StockReservationHolder): string {
  return `${type}\u0000${id}`;
}

/** Ce que des entrées et des sorties changent à chaque ligne de solde, dans l'ordre des verrous. */
export function deltasOf(lines: readonly StockPostingLine[]): readonly StockDelta[] {
  const deltas = new Map<string, StockDelta>();
  for (const line of lines) {
    if (line.kind === "move") {
      continue;
    }
    const key = {
      locationId: line.place.locationId,
      itemRef: line.itemRef,
      lotRef: line.lotRef ?? NO_LOT,
    };
    const signed = line.kind === "exit" ? -line.quantity : line.quantity;
    const before = deltas.get(balanceKey(key))?.delta ?? 0;
    deltas.set(balanceKey(key), { ...key, delta: before + signed });
  }
  return [...deltas.entries()].sort(([a], [b]) => compareCodes(a, b)).map(([, delta]) => delta);
}

/**
 * **Qui perd sa promesse quand un constat laisse moins de pièces que de
 * promesses** (`plan-stock.md`, § 5.3, § 8) : les réservations les plus
 * récentes d'abord, jusqu'à couvrir, et chaque détenteur **en entier** — une
 * promesse ne se tient pas à moitié (§ 5.4). Un détenteur relâché pour une
 * ligne allège aussi les suivantes.
 *
 * @param reservations les vivantes de ces lignes de solde.
 */
export function holdersToRelease(
  deltas: readonly StockDelta[],
  balances: readonly ReservedBalance[],
  reservations: readonly StockReservation[],
): readonly StockReservationHolder[] {
  const released = new Map<string, StockReservationHolder>();
  const byKey = new Map(balances.map((balance) => [balanceKey(balance), balance]));
  const newestFirst = [...reservations].sort(
    (a, b) =>
      b.toPersistence().placedAt.getTime() - a.toPersistence().placedAt.getTime() ||
      compareCodes(b.id, a.id),
  );
  for (const change of deltas) {
    const key = balanceKey(change);
    const { onHand, reserved } = byKey.get(key) ?? { onHand: 0, reserved: 0 };
    const here = newestFirst.filter((reservation) => balanceKey(reservation) === key);
    let excess = reserved - (onHand + change.delta);
    excess -= quantityHeldBy(here, released);
    for (const { holder } of here) {
      if (excess > 0 && !released.has(holderKey(holder))) {
        released.set(holderKey(holder), holder);
        excess -= quantityHeldBy(here, new Map([[holderKey(holder), holder]]));
      }
    }
  }
  return [...released.values()];
}

function quantityHeldBy(
  reservations: readonly StockReservation[],
  holders: ReadonlyMap<string, StockReservationHolder>,
): number {
  return reservations
    .filter((reservation) => holders.has(holderKey(reservation.holder)))
    .reduce((sum, reservation) => sum + reservation.quantity, 0);
}
