/**
 * **De quelle société est ce lieu ?** Déclarée et tenue par le programme, lue
 * par la billetterie pour poser le mur sur les salles d'un lieu.
 */
export abstract class VenueCompanies {
  /** `false` : le lieu n'existe pas, ou n'est d'aucune de ces sociétés — le mur est dans la requête. */
  abstract owns(venueId: string, legalEntityIds: readonly string[]): Promise<boolean>;
}
