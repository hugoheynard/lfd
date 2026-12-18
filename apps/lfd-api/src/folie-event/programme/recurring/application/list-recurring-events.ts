import type { FolieEventRecurringEventSummaryView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyScopes } from "../../access/domain/ports/company-scopes.js";
import { RecurringEventReader } from "../domain/ports/recurring-event.reader.js";
import { recurringSummaryView } from "./recurring-event.views.js";

export class ListRecurringEventsQuery {
  constructor(
    readonly legalEntityId: string | undefined,
    readonly staffUserId: string,
  ) {}
}

@QueryHandler(ListRecurringEventsQuery)
export class ListRecurringEventsHandler implements IQueryHandler<
  ListRecurringEventsQuery,
  readonly FolieEventRecurringEventSummaryView[]
> {
  constructor(
    private readonly scopes: CompanyScopes,
    private readonly reader: RecurringEventReader,
  ) {}

  async execute({
    legalEntityId,
    staffUserId,
  }: ListRecurringEventsQuery): Promise<readonly FolieEventRecurringEventSummaryView[]> {
    const records = await this.reader.list({ legalEntityId }, await this.scopes.of(staffUserId));
    return records.map(recurringSummaryView);
  }
}
