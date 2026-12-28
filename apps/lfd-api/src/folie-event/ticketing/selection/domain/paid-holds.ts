import type { SeatHold } from "./seat-hold.js";
import type { SelectionSnapshot } from "./selection-snapshot.js";

/**
 * **Les gardes qu'un paiement a engagées** (`plan-e4.md`, § 5.3) : celles qui
 * sont encore `paying`, converties, ou rendues PAR l'abandon du paiement.
 *
 * Une garde rendue avant « payer » l'a été par l'acheteur, sélection ouverte,
 * à un instant antérieur ; l'abandon du paiement rend les siennes à l'instant
 * même où la sélection échoit (`abandonPayment`). Une sélection qui a été
 * payée (`payingUntil` posé) ne peut échoir que par cet abandon : les gardes
 * rendues à `expiredAt` sont donc exactement celles du paiement.
 */
export function paidHoldsOf(selection: SelectionSnapshot): readonly SeatHold[] {
  if (selection.payingUntil === null) {
    return [];
  }
  const expiredAt = selection.expiredAt?.getTime() ?? null;
  return selection.holds.filter(
    (hold) =>
      hold.state === "paying" ||
      hold.state === "converted" ||
      (hold.state === "released" && hold.releasedAt?.getTime() === expiredAt),
  );
}
