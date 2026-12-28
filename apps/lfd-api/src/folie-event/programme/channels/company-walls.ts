/** Les sociétés qu'une personne gère, telles qu'une requête de la billetterie les porte. */
export interface CompanyWall {
  includes(legalEntityId: string): boolean;
  /** Pour le `where` : `legal_entity_id IN (…)`. Vide, la requête ne rend rien. */
  readonly legalEntityIds: readonly string[];
}

/**
 * **Le mur entre sociétés**, publié par le programme qui le tient
 * (`plan-e1.md`, § 6) : la billetterie pose le même sur ses routes de
 * l'équipe. Relu en base à chaque requête : une personne retirée d'une
 * société la perd à la requête suivante.
 */
export abstract class CompanyWalls {
  /** @param staffUserId la fiche que le garde a résolue, jamais une valeur du client. */
  abstract of(staffUserId: string): Promise<CompanyWall>;
}
