import type { FulfillmentMethod } from "@lfd/contracts";

import { ShopTillOrderNotPickupError } from "../errors/shop-till-order-errors.js";
import { collectsAtHandover, type SettlementVenue } from "../value-objects/settlement-venue.js";

/**
 * Une commande **à payer au retrait** se retire : personne n'encaisse à la
 * porte. Déjà réglée ailleurs, elle se livre aussi (décidé par Hugo le
 * 2026-12-29). Opposé tôt par la saisie (avant toute composition) et de
 * nouveau par l'agrégat (`Order.settleOutsideUs`).
 *
 * @throws {ShopTillOrderNotPickupError} une livraison.
 */
export function ensureShopTillPickup(method: FulfillmentMethod, venue: SettlementVenue): void {
  if (method !== "pickup" && collectsAtHandover(venue)) {
    throw new ShopTillOrderNotPickupError();
  }
}
