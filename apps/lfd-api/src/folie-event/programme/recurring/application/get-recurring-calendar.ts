import type { FolieEventRecurringCalendarView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyScopes } from "../../access/domain/ports/company-scopes.js";
import { EventReader } from "../../event/domain/ports/event.reader.js";
import { RecurringEventNotFoundError } from "../domain/errors/recurring-errors.js";
import { RecurringEventReader } from "../domain/ports/recurring-event.reader.js";
import { recurringCalendarView } from "./recurring-event.views.js";
import { RecurringDesk } from "./recurring-support.js";

export class GetRecurringCalendarQuery {
  constructor(
    readonly id: string,
    readonly staffUserId: string,
  ) {}
}

/** Toutes les dates du rendez-vous, créées ou non : on les voit avant de les préparer. */
@QueryHandler(GetRecurringCalendarQuery)
export class GetRecurringCalendarHandler implements IQueryHandler<
  GetRecurringCalendarQuery,
  FolieEventRecurringCalendarView
> {
  constructor(
    private readonly scopes: CompanyScopes,
    private readonly reader: RecurringEventReader,
    private readonly events: EventReader,
    private readonly desk: RecurringDesk,
  ) {}

  async execute({
    id,
    staffUserId,
  }: GetRecurringCalendarQuery): Promise<FolieEventRecurringCalendarView> {
    const scope = await this.scopes.of(staffUserId);
    const record = await this.reader.one(id, scope);
    if (record === null) {
      throw new RecurringEventNotFoundError();
    }
    return recurringCalendarView(record, await this.events.datesOf(id, scope), this.desk.today());
  }
}
