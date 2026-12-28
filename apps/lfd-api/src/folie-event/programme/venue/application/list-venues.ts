import type { FolieEventVenueView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyScopes } from "../../access/domain/ports/company-scopes.js";
import { VenueReader, type VenueFilters } from "../domain/ports/venue.reader.js";
import { VenueAttendances } from "./venue-attendances.js";
import { venueView } from "./venue.views.js";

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
    private readonly attendances: VenueAttendances,
  ) {}

  async execute(query: ListVenuesQuery): Promise<readonly FolieEventVenueView[]> {
    const venues = await this.reader.list(query.filters, await this.scopes.of(query.staffUserId));
    const attendances = await this.attendances.of(venues);
    return venues.map((venue) => venueView(venue, attendances.get(venue.id)));
  }
}
