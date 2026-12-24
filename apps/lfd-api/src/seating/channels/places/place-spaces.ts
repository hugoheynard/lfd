/** Un espace d'un lieu, tel que l'application le nomme. */
export interface PlaceSpace {
  readonly id: string;
  /** Le lieu, tel que l'application le désigne. */
  readonly placeId: string;
  readonly name: string;
  /** Combien de personnes y tiennent en même temps ; `null` : pas encore dit. */
  readonly maxAttendance: number | null;
  readonly archived: boolean;
}

/**
 * **Les espaces d'un lieu**, déclarés et tenus par le plan de table, lus par
 * l'application pour dire où se tient un événement.
 *
 * 🔴 SANS mur : l'appelant ne donne que des lieux qu'il a déjà le droit de lire.
 */
export abstract class PlaceSpaces {
  /** Archivés compris, par nom : un événement passé garde le sien. */
  abstract in(placeType: string, placeIds: readonly string[]): Promise<readonly PlaceSpace[]>;
}
