import type { TicketText } from "../../../tickets/domain/ticket.js";
import type { ResaleListingSnapshot } from "../resale-listing.js";

/** Une revente avec les personnes et le billet qu'elle concerne. */
export interface EventResale {
  readonly listing: ResaleListingSnapshot;
  readonly sellerName: string;
  readonly sellerEmail: string;
  readonly ticketCode: string;
  readonly ticketTypeName: TicketText;
  readonly startsAt: Date;
  /** Un acheteur la tient jusque-là au plus ; `null` : personne. */
  readonly heldUntil: Date | null;
  /** L'acheteur ; `null` : pas vendue. */
  readonly buyerName: string | null;
  /** Une décision rembourse déjà le vendeur. */
  readonly refunded: boolean;
}

export interface EventResalesPage {
  readonly resales: readonly EventResale[];
  readonly total: number;
}

export interface EventResalesSearch {
  readonly eventId: string;
  /** Le mur : seule cette société est lue. */
  readonly legalEntityId: string;
  readonly offset: number;
  readonly limit: number;
}

/**
 * **Les reventes d'un événement**, pour l'équipe (`plan-e6.md`, § 6.6) : celles
 * en vente d'abord, dans l'ordre où elles partiront, puis les autres, les plus
 * récentes d'abord. Elle montre des noms : le droit des inscrits.
 */
export abstract class EventResalesReader {
  abstract page(search: EventResalesSearch): Promise<EventResalesPage>;
}
