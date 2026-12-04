/**
 * **Le nom des entités, par identifiant** — archivées comprises, rien d'autre
 * que la raison sociale.
 *
 * Pour qui liste des pièces de plusieurs entités et doit dire de laquelle
 * chacune est (la page Chorus Pro, les virements attendus) : une lecture pour
 * tout le lot, jamais une par pièce.
 */
export abstract class EntityNames {
  /**
   * Le nom de chaque entité trouvée ; un identifiant qui n'en désigne aucune
   * est absent de la réponse.
   */
  abstract namesOf(legalEntityIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}
