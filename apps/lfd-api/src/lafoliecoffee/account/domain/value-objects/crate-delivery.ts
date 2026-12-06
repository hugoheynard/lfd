import {
  CRATE_PICKUP_DAYS,
  CRATE_PICKUP_MODES,
  CRATE_PICKUP_TIME_PATTERN,
  type CrateDelivery,
} from "@lfd/backoffice-contracts";

import {
  InvalidCratePickupSlotError,
  InvalidCratePickupTimeError,
} from "../errors/crate-delivery-errors.js";

/**
 * **La récupération de contenant d'une adresse** — une heure fixe, un créneau
 * ou une échéance, le jour même ou le lendemain. Les heures sont `HH:MM` sur
 * 24 heures ; un créneau finit après son début, et seul un créneau porte une
 * fin. Rend une copie, jamais l'objet reçu.
 *
 * @throws {InvalidCratePickupTimeError} une heure, un mode ou un jour illisible.
 * @throws {InvalidCratePickupSlotError} un créneau sans fin, ou qui ne finit pas après son début.
 */
export function crateDeliveryOf(crate: CrateDelivery): CrateDelivery {
  if (
    !CRATE_PICKUP_MODES.includes(crate.mode) ||
    !CRATE_PICKUP_DAYS.includes(crate.pickupDay) ||
    !CRATE_PICKUP_TIME_PATTERN.test(crate.pickupTime) ||
    (crate.pickupEnd !== null && !CRATE_PICKUP_TIME_PATTERN.test(crate.pickupEnd))
  ) {
    throw new InvalidCratePickupTimeError();
  }
  if (crate.mode !== "slot") {
    // Une fin n'a de sens que pour un créneau : on ne garde pas un reste d'édition.
    return {
      mode: crate.mode,
      pickupTime: crate.pickupTime,
      pickupEnd: null,
      pickupDay: crate.pickupDay,
    };
  }
  // `HH:MM` se compare comme une chaîne : l'ordre des caractères est celui des heures.
  if (crate.pickupEnd === null || crate.pickupEnd <= crate.pickupTime) {
    throw new InvalidCratePickupSlotError();
  }
  return {
    mode: "slot",
    pickupTime: crate.pickupTime,
    pickupEnd: crate.pickupEnd,
    pickupDay: crate.pickupDay,
  };
}
