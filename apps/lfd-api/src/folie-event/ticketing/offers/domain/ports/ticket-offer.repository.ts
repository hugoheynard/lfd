import type { TicketOffer } from "../ticket-offer.js";

/** **Les offres, en écriture**, dans la transaction de l'appelant, avant leurs billets. */
export abstract class TicketOfferRepository {
  abstract add(offers: readonly TicketOffer[]): Promise<void>;
}
