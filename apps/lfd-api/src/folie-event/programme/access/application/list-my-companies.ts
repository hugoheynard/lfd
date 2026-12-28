import type { FolieEventCompanyView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { EntitiesInService } from "../../../../legal-entities/channels/readings/entities-in-service.js";
import { EntityNames } from "../../../../legal-entities/channels/readings/entity-names.js";
import { CompanyScopes } from "../domain/ports/company-scopes.js";
import { companiesNamed } from "./company-listing.js";

export class ListMyCompaniesQuery {
  constructor(readonly staffUserId: string) {}
}

/** Les sociétés que la personne gère — et aucune autre, pas même leur nombre. */
@QueryHandler(ListMyCompaniesQuery)
export class ListMyCompaniesHandler implements IQueryHandler<
  ListMyCompaniesQuery,
  readonly FolieEventCompanyView[]
> {
  constructor(
    private readonly scopes: CompanyScopes,
    private readonly names: EntityNames,
    private readonly inService: EntitiesInService,
  ) {}

  async execute(query: ListMyCompaniesQuery): Promise<readonly FolieEventCompanyView[]> {
    const scope = await this.scopes.of(query.staffUserId);
    return companiesNamed(scope.legalEntityIds, { names: this.names, inService: this.inService });
  }
}
