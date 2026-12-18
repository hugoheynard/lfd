import type { FolieEventText } from "@lfd/backoffice-contracts";

/**
 * Ce que l'équipe lit des places d'un événement (`plan-e2.md`, § 8.2). Ces formes
 * vivent dans l'API tant qu'aucun écran ne les lit, comme `offer.views.ts` : le
 * back-office les emportera dans ses contrats quand il les lira
 * (`pnpm gate contracts-audiences`).
 */

/** Une séance : sa capacité, les places données (inscriptions et offerts), ce qui reste. */
export interface FolieEventSessionSeatsView {
  readonly id: string;
  /** Le début, ISO. */
  readonly startsAt: string;
  readonly capacity: number;
  readonly taken: number;
  /** Jamais sous zéro : une capacité baissée à l'égal des places prises en laisse zéro. */
  readonly remaining: number;
}

/** Un tarif : son quota, les places données, ce qui reste. */
export interface FolieEventTicketTypeSeatsView {
  readonly id: string;
  readonly name: FolieEventText;
  /** `null` : seules les places des séances limitent ce tarif. */
  readonly quota: number | null;
  readonly taken: number;
  /** `null` : sans quota. */
  readonly remaining: number | null;
}

/** **Les places d'un événement**, lues à chaque appel : la jauge du programme, le compte de la billetterie. */
export interface FolieEventSeatsView {
  readonly sessions: readonly FolieEventSessionSeatsView[];
  readonly ticketTypes: readonly FolieEventTicketTypeSeatsView[];
}
