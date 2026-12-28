import type { FolieEventCardAccountsView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { PaymentMethodsOfEntity } from "../../../../payment/channels/requests/index.js";
import { CompanyNotManagedError } from "../../shared/domain/programme-errors.js";
import { CompanyScopes } from "../domain/ports/company-scopes.js";

export class GetCompanyCardAccountsQuery {
  constructor(
    readonly legalEntityId: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Les comptes de carte prêts d'une société** que la personne gère
 * (`plan-e4.md`, § 15.1) : un rendez-vous en cours de création n'a pas encore
 * d'identifiant, sa société si. Le mur se juge avant la lecture : une société
 * hors du périmètre ne se lit pas « sans compte ».
 */
@QueryHandler(GetCompanyCardAccountsQuery)
export class GetCompanyCardAccountsHandler implements IQueryHandler<
  GetCompanyCardAccountsQuery,
  FolieEventCardAccountsView
> {
  constructor(
    private readonly scopes: CompanyScopes,
    private readonly methods: PaymentMethodsOfEntity,
  ) {}

  /** @throws {CompanyNotManagedError} inconnue, ou que la personne ne gère pas. */
  async execute(query: GetCompanyCardAccountsQuery): Promise<FolieEventCardAccountsView> {
    const scope = await this.scopes.of(query.staffUserId);
    if (!scope.includes(query.legalEntityId)) {
      throw new CompanyNotManagedError();
    }
    const methods = await this.methods.of(query.legalEntityId);
    return { accounts: methods?.card.accounts ?? [] };
  }
}
