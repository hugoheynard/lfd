import type { SettlementVenue } from "../value-objects/settlement-venue.js";

/**
 * **Pourquoi aucun e-mail ne part au client de cette commande** : qui tient la
 * relation à notre place, quand `customerMailsAllowed` répond non. Une phrase
 * pour l'équipe, partagée par les gestes qui écrivent au client (relances,
 * non-retrait, départ incomplet).
 */
export function noCustomerMailReasonOf(reference: string, venue: SettlementVenue | null): string {
  return venue === "billed_outside"
    ? `La commande ${reference} est facturée hors de l'application : c'est l'organisateur de l'événement qui prévient le client, aucun e-mail ne part de chez nous.`
    : `La commande ${reference} est réglée par une application tierce : c'est elle qui prévient le client, aucun e-mail ne part de chez nous.`;
}
