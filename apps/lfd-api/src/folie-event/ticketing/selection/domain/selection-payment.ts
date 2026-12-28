import { movePromoUse } from "./promo-use.js";
import type { SeatHold, SeatHoldState } from "./seat-hold.js";
import type { SelectionSnapshot } from "./selection-snapshot.js";

const MINUTE_MS = 60_000;

/**
 * Le paiement d'une sélection tient au plus quinze minutes après son échéance
 * (`plan-e4.md`, § 13, point 1) : une place tenue sans payer l'est au plus
 * `hold_minutes + 15` minutes. La base le tient aussi
 * (`selection_paying_until_within`).
 */
export const PAYING_GRACE_MINUTES = 15;

/**
 * Une sélection après une transition, et les gardes que cette transition a
 * fait bouger. L'utilisation du code suit ses gardes, dans le même mouvement.
 */
export interface MovedHolds {
  readonly next: SelectionSnapshot;
  readonly moved: readonly SeatHold[];
}

function moveHolds(
  state: SelectionSnapshot,
  from: SeatHoldState,
  to: SeatHoldState,
  releasedAt: Date | null,
): MovedHolds {
  const moved = state.holds
    .filter((hold) => hold.state === from)
    .map((hold) => ({ ...hold, state: to, releasedAt }));
  const holds = state.holds.map((hold) => moved.find(({ id }) => id === hold.id) ?? hold);
  const promo = movePromoUse(state.promo, from, to, releasedAt);
  return { next: { ...state, holds, promo }, moved };
}

/**
 * `open → expired` : l'échéance rend toutes les gardes `held`, et
 * l'utilisation du code avec elles.
 */
export function expireHolds(state: SelectionSnapshot, at: Date): MovedHolds {
  const { next, moved } = moveHolds(state, "held", "released", at);
  return { next: { ...next, state: "expired", expiredAt: at }, moved };
}

/**
 * `open → paying` : les gardes `held` passent `paying` et le paiement reçoit
 * son échéance, au plus quinze minutes après celle de la sélection. Les
 * gardes en cours de paiement ne se rendent plus qu'une fois l'intention
 * annulée.
 */
export function startPaying(state: SelectionSnapshot): MovedHolds {
  const { next, moved } = moveHolds(state, "held", "paying", null);
  const payingUntil = new Date(state.expiresAt.getTime() + PAYING_GRACE_MINUTES * MINUTE_MS);
  return { next: { ...next, state: "paying", payingUntil }, moved };
}

/** `paying → paid` : les gardes en cours de paiement deviennent des billets. */
export function convertHolds(state: SelectionSnapshot): MovedHolds {
  const { next, moved } = moveHolds(state, "paying", "converted", null);
  return { next: { ...next, state: "paid" }, moved };
}

/**
 * `paying → expired` : l'intention est annulée chez le prestataire, plus
 * aucun argent ne peut arriver — les gardes rendent enfin leurs places.
 */
export function abandonPayment(state: SelectionSnapshot, at: Date): MovedHolds {
  const { next, moved } = moveHolds(state, "paying", "released", at);
  return { next: { ...next, state: "expired", expiredAt: at }, moved };
}

/**
 * `paying → open` : `payment` a refusé de préparer l'intention, aucun argent
 * ne peut arriver — les gardes repassent `held` sous leur échéance d'origine,
 * et la sélection se paie à nouveau ou échoit comme avant « payer ».
 */
export function reopenHolds(state: SelectionSnapshot): MovedHolds {
  const { next, moved } = moveHolds(state, "paying", "held", null);
  return { next: { ...next, state: "open", payingUntil: null }, moved };
}
