/** Un espace où se tient un événement. */
export interface EventSpace {
  readonly id: string;
  readonly name: string;
  /** Combien de personnes y tiennent ; `null` : pas encore dit. */
  readonly maxAttendance: number | null;
}

/**
 * **Où se tient chaque événement** (`plan-des-salles.md`, S0), déclaré et tenu par le
 * programme, lu par la billetterie. Son choix, sinon celui de son événement récurrent.
 */
export abstract class EventSpaces {
  /**
   * Une liste vide : aucun espace choisi, alors que son lieu en a. Absent : un lieu sans
   * espace, pas de lieu, un événement inconnu ou hors du mur.
   */
  abstract of(
    eventIds: readonly string[],
    legalEntityIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly EventSpace[]>>;
}
