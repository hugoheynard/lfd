import { CompanyWalls, type CompanyWall } from "../../../../programme/channels/index.js";
import { OfferedTickets, type HeldOffers } from "../../domain/ports/offered-tickets.js";
import { TicketOfferRepository } from "../../domain/ports/ticket-offer.repository.js";
import type { TicketOffer } from "../../domain/ticket-offer.js";
import type { Tickets } from "../../../registration/application/__tests__/registration-doubles.js";

/**
 * Les doubles des gestes de l'équipe sur des billets, écrits à la main sur
 * les ports ; ils partagent le journal (`log`) des doubles de l'inscription.
 */

/** Le périmètre de qui appelle : ces sociétés, « arcs » par défaut. */
export class Scopes extends CompanyWalls {
  constructor(private readonly companies: readonly string[] = ["arcs"]) {
    super();
  }
  of(): Promise<CompanyWall> {
    const companies = this.companies;
    return Promise.resolve({ includes: (id) => companies.includes(id), legalEntityIds: companies });
  }
}

/** Les offerts valides ou entrés (le contrat du port), lus dans les billets du double. */
export class Offered extends OfferedTickets {
  constructor(
    private readonly log: string[],
    private readonly tickets: Tickets,
  ) {
    super();
  }
  /** Combien, parmi eux, viennent de la personne qui offre ; tous, sauf dit autrement. */
  byStaff: number | null = null;
  heldUnderLock(_wall: string, eventId: string): Promise<HeldOffers> {
    this.log.push("offres verrouillées");
    const total = this.tickets.rows.filter((ticket) => {
      const row = ticket.snapshot();
      return (ticket.isValid || ticket.isUsed) && row.eventId === eventId && row.offerId !== null;
    }).length;
    return Promise.resolve({ total, byStaff: this.byStaff ?? total });
  }
}

export class Offers extends TicketOfferRepository {
  readonly rows: TicketOffer[] = [];
  constructor(private readonly log: string[]) {
    super();
  }
  add(offers: readonly TicketOffer[]): Promise<void> {
    this.log.push("offres");
    this.rows.push(...offers);
    return Promise.resolve();
  }
}
