import type { LocalizedText as FolieEventText } from "../../shared/domain/localized-text.js";

/**
 * Ce que `/folie-event/public` rend au site de Folie Event, sans compte
 * (`documentation/folie-event/plan-e2.md`, § 8.1). Rien de personnel, ni numéro
 * `EV-…`, ni identifiant de société, ni version : une page publique ne dit que
 * ce qu'un visiteur peut lire. Les instants sont en ISO.
 *
 * Ces formes vivent dans l'API tant qu'aucun écran ne les lit : un contrat que
 * seule l'API lit n'a pas sa place dans un paquet de contrats
 * (`pnpm gate contracts-audiences`). Le site public (FE3) les emportera dans le
 * paquet de son audience.
 */

/** Un brouillon et un archivé n'existent pas pour le public. */
export type FolieEventPublicStatus = "published" | "paused" | "cancelled";

export interface FolieEventPublicVenueView {
  readonly name: string;
  readonly line1: string;
  readonly line2: string;
  readonly postalCode: string;
  readonly city: string;
  readonly countryCode: string;
}

/** Une soirée dans la liste : de quoi la montrer et y mener. */
export interface FolieEventPublicEventSummaryView {
  /** L'adresse de sa page. */
  readonly slug: string;
  readonly title: FolieEventText;
  readonly posterUrl: string | null;
  /** Le début de sa prochaine séance. */
  readonly startsAt: string;
  readonly venue: { readonly name: string; readonly city: string } | null;
}

export interface FolieEventPublicSessionView {
  readonly id: string;
  readonly doorsAt: string;
  readonly startsAt: string;
  readonly endsAt: string;
}

export interface FolieEventPublicTicketTypeView {
  readonly id: string;
  readonly name: FolieEventText;
  /** Toutes taxes comprises ; zéro pour un billet gratuit. */
  readonly priceCents: number;
  readonly maxPerOrder: number;
  /** `null` : en vente dès la publication. */
  readonly salesOpenAt: string | null;
  /** `null` : en vente jusqu'au début de la séance. */
  readonly salesCloseAt: string | null;
}

/** La page d'une soirée. Lue par une ancienne adresse, elle donne la courante dans `slug`. */
export interface FolieEventPublicEventView {
  readonly slug: string;
  readonly status: FolieEventPublicStatus;
  readonly title: FolieEventText;
  readonly text: FolieEventText | null;
  readonly posterUrl: string | null;
  readonly venue: FolieEventPublicVenueView | null;
  readonly sessions: readonly FolieEventPublicSessionView[];
  readonly ticketTypes: readonly FolieEventPublicTicketTypeView[];
}

/**
 * Les places qui restent, par séance et par tarif. Gardée quelques secondes
 * pour tous : un nombre affiché n'est jamais une promesse, l'inscription
 * tranche.
 */
export interface FolieEventPublicAvailabilityView {
  readonly sessions: readonly { readonly id: string; readonly remaining: number }[];
  /** `remaining: null` : le tarif n'a pas de quota, seules les séances le limitent. */
  readonly ticketTypes: readonly { readonly id: string; readonly remaining: number | null }[];
}
