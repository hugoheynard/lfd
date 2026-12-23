/** Un espace où se tient un événement. */
export interface EventSpace {
  readonly id: string;
  readonly name: string;
}

/**
 * **Où se tient chaque événement** (`plan-des-salles.md`, S0), déclaré et tenu par le
 * programme, lu par la billetterie. Son choix, sinon celui de son événement récurrent.
 */
export abstract class EventSpaces {
  /** Un événement sans espace, inconnu ou hors du mur est absent. */
  abstract of(
    eventIds: readonly string[],
    legalEntityIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly EventSpace[]>>;
}
