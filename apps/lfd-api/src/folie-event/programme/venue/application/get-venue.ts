import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyScopes } from "../../access/domain/ports/company-scopes.js";
import type { VenueSnapshot } from "../domain/entities/venue.js";
import { VenueNotFoundError } from "../domain/errors/venue-errors.js";
import { VenueReader } from "../domain/ports/venue.reader.js";

export class GetVenueQuery {
  constructor(
    readonly id: string,
    readonly staffUserId: string,
  ) {}
}

/** Le lieu ; hors de ses sociétés, il répond comme s'il n'existait pas. */
@QueryHandler(GetVenueQuery)
export class GetVenueHandler implements IQueryHandler<GetVenueQuery, VenueSnapshot> {
  constructor(
    private readonly scopes: CompanyScopes,
    private readonly reader: VenueReader,
  ) {}

  async execute(query: GetVenueQuery): Promise<VenueSnapshot> {
    const venue = await this.reader.one(query.id, await this.scopes.of(query.staffUserId));
    if (venue === null) {
      throw new VenueNotFoundError();
    }
    return venue;
  }
}
