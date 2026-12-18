import type { TicketMention, TicketState, TicketText } from "../domain/ticket.js";

/**
 * Ce que « mes billets » rend à qui tient le lien (`plan-e2.md`, § 8.1) : ce
 * que le jeton ouvre, et rien d'autre — ni l'adresse e-mail, ni la société,
 * ni l'événement par son identifiant. Les instants sont en ISO.
 *
 * Ces formes vivent dans l'API tant qu'aucun écran ne les lit (comme
 * `public-event.views.ts` du programme) : le site public (FE3) les emportera.
 */
export interface FolieEventPublicTicketView {
  readonly id: string;
  readonly code: string;
  readonly state: TicketState;
  readonly eventTitle: TicketText;
  readonly startsAt: string;
  readonly venueName: string | null;
  readonly ticketTypeName: TicketText;
  readonly priceCents: number;
  readonly mention: TicketMention;
  readonly organizer: string;
  /** Le jeton signé du QR ; `null` pour un billet annulé, qui n'entre plus. Un billet entré le garde. */
  readonly qr: string | null;
  readonly cancelledAt: string | null;
  /**
   * L'heure de sa première entrée (`state` vaut alors `used`, « entré ») ;
   * `null` sinon, ou tant que la porte ne l'a pas écrite.
   */
  readonly enteredAt: string | null;
}

export interface FolieEventPublicTicketsView {
  readonly holderName: string;
  readonly language: "fr" | "en";
  readonly tickets: readonly FolieEventPublicTicketView[];
}
