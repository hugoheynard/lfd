/**
 * **Le nom d'affichage de ces sociétés** (enseigne, sinon raison sociale) —
 * pour nommer une colonne du planificateur, que le bloc des paniers ne
 * connaît que par son identifiant. Une lecture pour toute une liste.
 */
export abstract class CompanyDisplayNamesReader {
  /** Une société absente manque à la réponse : l'appelant ne lui invente pas de nom. */
  abstract namesOf(companyIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}
