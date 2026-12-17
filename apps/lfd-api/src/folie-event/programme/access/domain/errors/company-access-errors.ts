import {
  BusinessError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus de l'accès aux sociétés. Chaque message nomme le cas et le geste
 * de sortie : il est lu par qui règle les accès, sans le code sous les yeux.
 */

export class ManagerNotFoundError extends ResourceNotFoundError {
  constructor(staffUserId: string) {
    super(
      "folie_event.company_access.manager_not_found",
      `La personne « ${staffUserId} » n'est pas dans l'annuaire de l'équipe : rechargez la page et choisissez-la dans la liste.`,
    );
  }
}

export class CompanyNotFoundError extends ResourceNotFoundError {
  constructor(legalEntityId: string) {
    super(
      "folie_event.company_access.company_not_found",
      `La société « ${legalEntityId} » n'existe pas : rechargez la page et choisissez-la dans la liste.`,
    );
  }
}

export class SuspendedManagerError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_event.company_access.manager_suspended",
      `${name} n'a plus accès au back-office (fiche suspendue) : réactivez sa fiche avant de lui ouvrir une société.`,
    );
  }
}

export class ArchivedCompanyNotGrantableError extends BusinessError {
  constructor(companyName: string) {
    super(
      "folie_event.company_access.company_archived",
      `La société « ${companyName} » est archivée : elle ne s'ouvre plus à personne. Remettez-la en service d'abord, si elle doit encore tenir des événements.`,
    );
  }
}
