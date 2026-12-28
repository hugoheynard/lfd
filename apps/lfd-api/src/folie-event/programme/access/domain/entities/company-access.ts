import { CompanyScope } from "../company-scope.js";
import {
  ArchivedCompanyNotGrantableError,
  SuspendedManagerError,
} from "../errors/company-access-errors.js";

/** Ce que l'accès doit savoir d'une société pour l'ouvrir. */
export interface GrantableCompany {
  readonly id: string;
  readonly name: string;
  readonly inService: boolean;
}

/** Ce que l'accès doit savoir de la personne pour lui ouvrir une société. */
export interface AccessHolder {
  readonly name: string;
  readonly active: boolean;
}

/**
 * **Les sociétés qu'une personne de l'équipe gère.**
 *
 * L'oubli ferme : une personne sans accès posé n'en a aucun. Ouvrir exige une
 * société en service et une personne active ; retirer se peut toujours, car un
 * accès de trop doit pouvoir se fermer quel que soit l'état de l'une ou de
 * l'autre.
 *
 * Une société archivée APRÈS l'ouverture reste gérée : son passé se consulte.
 */
export class CompanyAccess {
  readonly #companies: Set<string>;

  private constructor(
    readonly staffUserId: string,
    companies: Iterable<string>,
  ) {
    this.#companies = new Set(companies);
  }

  /** L'accès tel que la base le garde ; vide pour qui n'en a jamais eu. */
  static restore(staffUserId: string, companyIds: Iterable<string>): CompanyAccess {
    return new CompanyAccess(staffUserId, companyIds);
  }

  /**
   * Ouvre la société. `false` : elle l'était déjà, rien ne change.
   *
   * @throws {SuspendedManagerError} la personne est suspendue.
   * @throws {ArchivedCompanyNotGrantableError} la société est archivée.
   */
  grant(company: GrantableCompany, holder: AccessHolder): boolean {
    if (this.#companies.has(company.id)) {
      return false;
    }
    if (!holder.active) {
      throw new SuspendedManagerError(holder.name);
    }
    if (!company.inService) {
      throw new ArchivedCompanyNotGrantableError(company.name);
    }
    this.#companies.add(company.id);
    return true;
  }

  /** Retire la société. `false` : elle ne l'avait pas. */
  revoke(legalEntityId: string): boolean {
    return this.#companies.delete(legalEntityId);
  }

  get companyIds(): ReadonlySet<string> {
    return this.#companies;
  }

  /** Le mur que les lectures et les écritures du bloc portent. */
  scope(): CompanyScope {
    return CompanyScope.ofAccess(this);
  }
}
