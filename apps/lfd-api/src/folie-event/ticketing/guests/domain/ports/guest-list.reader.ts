import type { PurchaseState } from "../../../purchase/domain/purchase.js";
import type { TicketState, TicketText } from "../../../tickets/domain/ticket.js";

/** Un billet tel qu'il a été émis, avec la séance et le tarif qu'il imprime. */
export interface GuestTicket {
  readonly id: string;
  readonly code: string;
  readonly sessionId: string;
  readonly startsAt: Date;
  readonly ticketTypeId: string;
  readonly ticketTypeName: TicketText;
  readonly state: TicketState;
  readonly cancelledAt: Date | null;
  /** L'heure de sa première entrée ; `null` s'il n'est pas entré. */
  readonly enteredAt: Date | null;
  /** Annulé parce que donné : un autre billet de la ligne le remplace. */
  readonly given: boolean;
  /** Annulé parce que revendu : la place est à un autre client, d'une autre commande. */
  readonly resold: boolean;
  /** Qui l'a reçu, s'il a été donné ; `null` : il est à la personne de la ligne. */
  readonly holder: { readonly name: string; readonly email: string } | null;
  /** Qui vient avec ce billet ; `null` : non attribué. */
  readonly attendee: { readonly name: string; readonly email: string | null } | null;
}

/** Une inscription ou une commande payée et ses billets, ou une offre et son billet. */
export interface Guest {
  readonly kind: "registration" | "offer" | "purchase";
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly at: Date;
  /** `null` : rien n'a été payé. */
  readonly purchase: { readonly state: PurchaseState; readonly totalCents: number } | null;
  readonly tickets: readonly GuestTicket[];
}

export interface GuestSearch {
  readonly eventId: string;
  /** Le mur : seule cette société est lue. */
  readonly legalEntityId: string;
  /**
   * Des mots du nom ou de l'e-mail, ceux des personnes attribuées et des nouveaux
   * porteurs compris, sans casse ni accents ; à une ou deux fautes près si rien ne
   * répond exactement. `null` : tous.
   */
  readonly text: string | null;
  readonly offset: number;
  readonly limit: number;
}

export interface GuestPage {
  readonly guests: readonly Guest[];
  readonly total: number;
}

/**
 * **Les personnes attendues à un événement** (`plan-e2.md`, § 8.2), lues sur
 * les tables de la billetterie : les inscriptions, les commandes
 * payées et les billets offerts, la plus récente d'abord.
 */
export abstract class GuestListReader {
  abstract page(search: GuestSearch): Promise<GuestPage>;
}
