import type { FolieEventEventSummaryView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyScopes } from "../../access/domain/ports/company-scopes.js";
import { EventReader, type EventFilters } from "../domain/ports/event.reader.js";
import { eventSummaryView } from "./event.views.js";

export class ListEventsQuery {
  constructor(
    readonly filters: EventFilters,
    readonly staffUserId: string,
  ) {}
}

@QueryHandler(ListEventsQuery)
export class ListEventsHandler implements IQueryHandler<
  ListEventsQuery,
  readonly FolieEventEventSummaryView[]
> {
  constructor(
    private readonly scopes: CompanyScopes,
    private readonly reader: EventReader,
  ) {}

  async execute(query: ListEventsQuery): Promise<readonly FolieEventEventSummaryView[]> {
    const scope = await this.scopes.of(query.staffUserId);
    return (await this.reader.list(query.filters, scope)).map(eventSummaryView);
  }
}
