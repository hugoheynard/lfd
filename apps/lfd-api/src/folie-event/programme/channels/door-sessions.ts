import type { LocalizedText } from "../shared/domain/localized-text.js";

/**
 * Où en est l'événement pour la porte : `closed` couvre le brouillon,
 * l'annulé et l'archivé, pour lesquels aucun accès ne s'ouvre.
 */
export type DoorSessionStatus = "published" | "paused" | "closed";

/** Une séance, telle que la porte en a besoin. */
export interface DoorSession {
  readonly sessionId: string;
  readonly eventId: string;
  readonly legalEntityId: string;
  readonly title: LocalizedText;
  readonly status: DoorSessionStatus;
  readonly doorsAt: Date;
  readonly startsAt: Date;
  readonly endsAt: Date;
  /** Le maximum de présents du lieu ; `null` : l'événement n'a pas de lieu. */
  readonly maxAttendance: number | null;
}

/**
 * **La séance vue de la porte** (`plan-e3.md`, § 5) : déclarée et tenue par
 * le programme, lue par la billetterie pour ouvrir un accès de porte. La
 * fenêtre de la séance, le maximum du lieu, le titre et l'état de l'événement.
 * Sans verrou : un accès copie la fin de la séance à sa création.
 */
export abstract class DoorSessions {
  /**
   * `null` : la séance n'existe pas, a été enlevée de son événement, ou son
   * événement n'est d'aucune de ces sociétés — le mur est dans la requête.
   */
  abstract of(sessionId: string, legalEntityIds: readonly string[]): Promise<DoorSession | null>;
}
