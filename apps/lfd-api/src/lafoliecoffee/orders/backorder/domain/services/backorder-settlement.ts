import type { BackorderParticularVenue } from "@lfd/contracts";

import type { SettlementVenue } from "../../../domain/value-objects/settlement-venue.js";
import { BackorderBilledOutsideError } from "../errors/backorder-errors.js";

/**
 * **Le reste d'une commande peut-il se régler à la caisse de la boutique ?**
 * Non quand l'origine est facturée hors de l'application : la facture de
 * l'organisateur couvre déjà le tout, et la caisse l'encaisserait une seconde
 * fois. Il s'offre, ou s'abandonne.
 */
export function backorderCollectsAtTill(originVenue: SettlementVenue | null): boolean {
  switch (originVenue) {
    case "billed_outside":
      return false;
    case "shop_till":
    case "shop_till_prepaid":
    case "third_party_app":
    case null:
      return true;
  }
}

/** @throws {BackorderBilledOutsideError} la caisse, pour le reste d'une commande facturée ailleurs. */
export function ensureBackorderVenue(
  originVenue: SettlementVenue | null,
  wanted: BackorderParticularVenue,
): void {
  if (wanted === "shop_till" && !backorderCollectsAtTill(originVenue)) {
    throw new BackorderBilledOutsideError();
  }
}
