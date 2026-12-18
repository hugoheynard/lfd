import type { TicketState, TicketText } from "../../tickets/domain/ticket.js";

/**
 * Ce que l'équipe lit des inscrits d'un événement (`plan-e2.md`, § 8.2). Ces formes
 * vivent dans l'API tant qu'aucun écran ne les lit, comme `offer.views.ts` : le
 * back-office les emportera dans ses contrats quand il les lira
 * (`pnpm gate contracts-audiences`).
 */

/** `registration` : la personne s'est inscrite ; `offer` : l'équipe lui a offert un billet. */
export type FolieEventGuestKind = "registration" | "offer";

/** Un billet, tel qu'il a été émis : la séance et le tarif qu'il imprime. */
export interface FolieEventGuestTicketView {
  readonly id: string;
  /** Le code court, celui qui se dicte à la porte. */
  readonly code: string;
  readonly sessionId: string;
  /** Le début de la séance, ISO, tel que le billet le porte. */
  readonly startsAt: string;
  readonly ticketTypeId: string;
  readonly ticketTypeName: TicketText;
  readonly state: TicketState;
  /** ISO ; `null` tant qu'il est valide. */
  readonly cancelledAt: string | null;
}

/** Une personne attendue : une inscription et ses billets, ou un billet offert. */
export interface FolieEventGuestView {
  readonly kind: FolieEventGuestKind;
  /** L'identifiant de l'inscription, ou celui de l'offre. */
  readonly id: string;
  readonly name: string;
  readonly email: string;
  /** Quand elle s'est inscrite, ou quand on lui a offert le billet, ISO. */
  readonly at: string;
  readonly tickets: readonly FolieEventGuestTicketView[];
}

/** Une page des inscrits, la plus récente d'abord. */
export interface FolieEventGuestsPageView {
  readonly items: readonly FolieEventGuestView[];
  /** Combien répondent à la recherche, toutes pages confondues. */
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
}
