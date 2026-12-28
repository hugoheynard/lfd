import type { CompanyScope } from "../company-scope.js";

/**
 * **Le périmètre de qui appelle**, relu en base à chaque requête : une personne
 * retirée d'une société la perd à la requête suivante. Sans verrou.
 */
export abstract class CompanyScopes {
  /** @param staffUserId la fiche que le garde a résolue, jamais une valeur du client. */
  abstract of(staffUserId: string): Promise<CompanyScope>;
}
