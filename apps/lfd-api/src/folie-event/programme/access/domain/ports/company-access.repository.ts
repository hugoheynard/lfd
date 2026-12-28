import type { CompanyAccess } from "../entities/company-access.js";

/** Le port d'écriture : l'agrégat entre et sort, jamais une ligne. */
export abstract class CompanyAccessRepository {
  /**
   * L'accès de la personne, vide si elle n'en a pas. À appeler dans l'unité de
   * travail du geste : il fait attendre tout autre geste sur la même personne,
   * y compris quand elle n'a encore aucune ligne à verrouiller.
   */
  abstract load(staffUserId: string): Promise<CompanyAccess>;

  abstract save(access: CompanyAccess, at: Date): Promise<void>;
}
