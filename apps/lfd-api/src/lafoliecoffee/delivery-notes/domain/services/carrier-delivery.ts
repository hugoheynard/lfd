import type { CarrierDelivery } from "@lfd/backoffice-contracts";
import type { SheetFulfillment } from "@lfd/contracts";

import type { OrderCarrierFacts } from "../../../orders/domain/ports/order-carrier-facts.reader.js";

type SheetCrate = NonNullable<OrderCarrierFacts["crate"]>;

const DAY_WORDS: Readonly<Record<SheetCrate["pickupDay"], string>> = {
  same_day: "le jour même",
  next_day: "le lendemain",
};

/**
 * Ce que le BL du transporteur dit de la livraison ; `undefined` en retrait —
 * personne ne sonne chez personne — ou quand ces faits n'ont pas été lus.
 */
export function carrierDeliveryOf(
  fulfillment: SheetFulfillment,
  facts: OrderCarrierFacts | undefined,
): CarrierDelivery | undefined {
  if (fulfillment.method !== "delivery" || facts === undefined) {
    return undefined;
  }
  return {
    contact: facts.contact,
    cratePickup: facts.crate === null ? null : crateMoment(facts.crate),
  };
}

/** « 14:00 – 16:00, le lendemain » — les heures s'écrivent comme le créneau du BL. */
function crateMoment(crate: SheetCrate): string {
  return `${crateHours(crate)}, ${DAY_WORDS[crate.pickupDay]}`;
}

function crateHours(crate: SheetCrate): string {
  if (crate.mode === "deadline") {
    return `avant ${crate.pickupTime}`;
  }
  return crate.mode === "slot" && crate.pickupEnd !== null
    ? `${crate.pickupTime} – ${crate.pickupEnd}`
    : `à ${crate.pickupTime}`;
}
