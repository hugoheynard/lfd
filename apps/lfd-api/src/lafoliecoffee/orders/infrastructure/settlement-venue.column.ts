import type { SettlementVenue as SettlementVenueColumn } from "../../../platform/database/client/client.js";
import { TechnicalError } from "../../../platform/shared/errors/app-error.js";
import {
  SETTLEMENT_VENUES,
  type SettlementVenue,
} from "../domain/value-objects/settlement-venue.js";

/**
 * Une commande dont le lieu de règlement est en base mais que le domaine ne
 * connaît pas encore : la colonne admet `shop_till_prepaid` et
 * `third_party_app`, que rien n'écrit tant que le domaine ne les pose pas
 * (`documentation/commandes/passation/plan-modes-de-reglement-particulier.md`).
 * La lire comme `shop_till` ou comme « sans lieu » ferait encaisser au
 * comptoir une commande déjà réglée : on refuse plutôt.
 */
export class SettlementVenueUnreadableError extends TechnicalError {
  constructor(orderId: string, venue: string) {
    super(
      "orders.settlement_venue_unreadable",
      `La commande ${orderId} porte un lieu de règlement « ${venue} » que cette version ne sait pas lire : ` +
        "elle n'a été ni lue ni modifiée. Signalez-le à l'équipe technique avec ce numéro.",
    );
  }
}

/** La colonne `orders.settlement_venue` → le lieu du domaine, ou le refus. */
export function settlementVenueOf(
  orderId: string,
  column: SettlementVenueColumn | null,
): SettlementVenue | null {
  if (column === null) return null;
  const venue = SETTLEMENT_VENUES.find((known) => known === column);
  if (venue === undefined) throw new SettlementVenueUnreadableError(orderId, column);
  return venue;
}
