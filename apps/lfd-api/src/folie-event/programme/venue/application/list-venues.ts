import type { FolieEventVenueView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyScopes } from "../../access/domain/ports/company-scopes.js";
import { VenueReader, type VenueFilters } from "../domain/ports/venue.reader.js";

export class ListVenuesQuery {
  constructor(
    readonly filters: VenueFilters,
    readonly staffUserId: string,
  ) {}
}

@QueryHandler(ListVenuesQuery)
export class ListVenuesHandler implements IQueryHandler<
  ListVenuesQuery,
  readonly FolieEventVenueView[]
> {
  constructor(
    private readonly scopes: CompanyScopes,
    private readonly reader: VenueReader,
  ) {}

  async execute(query: ListVenuesQuery): Promise<readonly FolieEventVenueView[]> {
    return this.reader.list(query.filters, await this.scopes.of(query.staffUserId));
  }
}
