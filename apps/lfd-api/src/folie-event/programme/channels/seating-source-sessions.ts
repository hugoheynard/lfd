import type { SeatingSession } from "./seating-sessions.js";

/** Une séance dont une autre peut reprendre le plan de table. */
export interface SeatingSourceSession extends Pick<SeatingSession, "title" | "startsAt"> {
  readonly id: string;
  /** `true` : la nouvelle date la remplace ; `false` : une autre date du même rendez-vous. */
  readonly replaced: boolean;
}

/**
 * **De quelles séances celle-ci peut reprendre le plan** (`plan-de-table.md`,
 * § 10) : celle dont elle est le report, en remontant de report en report, puis
 * les autres dates de son rendez-vous.
 */
export abstract class SeatingSourceSessions {
  /**
   * Toutes de la MÊME société que la séance demandée : la condition est dans la
   * requête, et l'accès à l'une vaut pour les autres. Le report d'abord, puis les
   * dates les plus proches. Séance inconnue : aucune.
   */
  abstract of(sessionId: string): Promise<readonly SeatingSourceSession[]>;
}
