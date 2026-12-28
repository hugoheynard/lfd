import type { CompanyScope } from "../../../access/domain/company-scope.js";
import type { EventRecord } from "./event.reader.js";

export const EVENT_LIST_VIEWS = [
  "upcoming",
  "draft",
  "published",
  "paused",
  "past",
  "cancelled",
  "archived",
] as const;
export type EventListView = (typeof EVENT_LIST_VIEWS)[number];

/** Où la page précédente s'est arrêtée ; `at` `null` : sur un événement sans séance. */
export interface EventCursor {
  readonly at: Date | null;
  readonly id: string;
}

export interface EventCriteria {
  readonly view: EventListView;
  readonly legalEntityId?: string | undefined;
  readonly recurringEventId?: string | undefined;
  /** Des mots du titre, du numéro, du lieu, du thème ou du récurrent, accents ignorés. */
  readonly text?: string | undefined;
  readonly after?: EventCursor | undefined;
}

export interface EventPage {
  readonly records: readonly EventRecord[];
  readonly next: EventCursor | null;
}

/**
 * **La liste des événements, page par page**, bornée aux sociétés de la personne. Un
 * événement se range à sa prochaine séance, sinon à sa dernière : le plus proche
 * d'abord, ceux sans séance en tête ; les finis, annulés et archivés, à rebours.
 */
export abstract class EventSearch {
  abstract page(
    criteria: EventCriteria,
    now: Date,
    size: number,
    scope: CompanyScope,
  ): Promise<EventPage>;
}
