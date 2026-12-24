import type { SpaceHolder } from "../entities/space-choice.js";

/** Un événement, ou un événement récurrent, vu de ses espaces. */
export interface HeldSpaces {
  readonly holder: SpaceHolder;
  readonly legalEntityId: string;
  /** Le titre français. */
  readonly title: string;
  /** Le numéro de l'événement ; `null` : un événement récurrent. */
  readonly number: string | null;
  readonly venueId: string | null;
  /** Le maximum saisi sur son lieu ; `null` : sans lieu. */
  readonly venueMaxAttendance: number | null;
  readonly recurringEventId: string | null;
  /** Son choix ; `null` : aucun. */
  readonly own: readonly string[] | null;
  /** Celui de son événement récurrent ; `null` : aucun, ou pas de récurrent. */
  readonly recurring: readonly string[] | null;
  readonly version: number;
}

/** Une autre séance, au même lieu, dont l'horaire croise celui de l'événement. */
export interface OverlappingSession {
  readonly eventId: string;
  readonly title: string;
  readonly startsAt: Date;
}

/** La lecture, le mur dans chaque `where`. */
export abstract class SpaceHolders {
  abstract of(
    holders: readonly SpaceHolder[],
    legalEntityIds: readonly string[],
  ): Promise<readonly HeldSpaces[]>;

  /** Ni annulées, ni archivées, ni de l'événement lui-même. */
  abstract overlapping(
    eventId: string,
    legalEntityIds: readonly string[],
  ): Promise<readonly OverlappingSession[]>;
}
