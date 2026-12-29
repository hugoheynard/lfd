import type { FulfillmentMethod } from "@lfd/contracts";

import {
  collectsAtHandover,
  type SettlementVenue,
} from "../../../domain/value-objects/settlement-venue.js";
import { ShopTillOrderRevisedToDeliveryError } from "../errors/shop-till-revision.error.js";

/**
 * Une commande **à payer au retrait** reste un retrait à chaque révision :
 * personne n'encaisse à la porte. Déjà réglée ailleurs — application tierce,
 * prépaiement en boutique —, elle peut passer en livraison (décidé par Hugo le
 * 2026-12-29). Jugée sur la composition révisée.
 *
 * @throws {ShopTillOrderRevisedToDeliveryError} la révision demande une livraison.
 */
export function ensureShopTillStaysPickup(
  order: { readonly settlementVenue: SettlementVenue | null },
  revisedMethod: FulfillmentMethod,
): void {
  if (collectsAtHandover(order.settlementVenue) && revisedMethod !== "pickup") {
    throw new ShopTillOrderRevisedToDeliveryError();
  }
}
