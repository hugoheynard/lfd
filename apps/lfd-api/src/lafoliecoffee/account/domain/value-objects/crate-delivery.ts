import {
  CRATE_PICKUP_DAYS,
  CRATE_PICKUP_TIME_PATTERN,
  type CrateDelivery,
} from "@lfd/backoffice-contracts";

import { InvalidCratePickupTimeError } from "../errors/crate-delivery-errors.js";

/**
 * **La récupération de contenant d'une adresse** — une heure `HH:MM` sur 24 heures,
 * le jour même ou le lendemain. Rend une copie, jamais l'objet reçu.
 *
 * @throws {InvalidCratePickupTimeError}
 */
export function crateDeliveryOf(crate: CrateDelivery): CrateDelivery {
  if (
    !CRATE_PICKUP_TIME_PATTERN.test(crate.pickupTime) ||
    !CRATE_PICKUP_DAYS.includes(crate.pickupDay)
  ) {
    throw new InvalidCratePickupTimeError();
  }
  return { pickupTime: crate.pickupTime, pickupDay: crate.pickupDay };
}
