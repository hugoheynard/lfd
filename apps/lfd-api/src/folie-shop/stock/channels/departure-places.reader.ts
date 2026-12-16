/** Une adresse d'où des pièces peuvent partir, avec ce que l'équipe y lit. */
export interface DeparturePlace {
  readonly locationId: string;
  readonly locationName: string;
  readonly binId: string;
  readonly binCode: string;
}

/**
 * **Peut-on faire partir des pièces de cette adresse ?** (`plan-stock.md`,
 * § 4.8) Les achats le demandent en écrivant la ligne d'un retour, pour que
 * l'erreur se voie avant l'expédition.
 */
export abstract class DeparturePlacesReader {
  /**
   * Refuse dans les mots du stock un emplacement inconnu, archivé ou en
   * transit, et une adresse qui n'est pas la sienne.
   */
  abstract placeOf(locationId: string, binId: string): Promise<DeparturePlace>;
}
