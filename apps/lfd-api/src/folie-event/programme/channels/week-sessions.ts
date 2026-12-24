import type { EventStatus } from "../event/domain/entities/event-lifecycle.js";

/** Une séance d'une période, avec de quoi la reconnaître. */
export interface WeekSession {
  readonly sessionId: string;
  readonly eventId: string;
  /** Le titre français, que l'équipe reconnaît. */
  readonly title: string;
  readonly posterUrl: string | null;
  readonly status: Exclude<EventStatus, "archived">;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly venueName: string | null;
  readonly capacity: number;
  /** L'équipe l'a mise en avant. */
  readonly featured: boolean;
}

/**
 * **Les séances d'une période** (`tableau-de-bord.md`), déclarées et tenues par le
 * programme, lues par la billetterie pour la première page. Sans verrou.
 */
export abstract class WeekSessions {
  /**
   * Celles qui commencent de `from` compris à `to` exclu, par heure de début : ni
   * enlevées de leur événement, ni d'un événement archivé. Le mur est dans la requête.
   */
  abstract between(
    from: Date,
    to: Date,
    legalEntityIds: readonly string[],
  ): Promise<readonly WeekSession[]>;
}
