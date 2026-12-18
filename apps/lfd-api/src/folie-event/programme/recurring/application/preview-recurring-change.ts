import type { FolieEventRecurringPreviewView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyScopes } from "../../access/domain/ports/company-scopes.js";
import { Event } from "../../event/domain/entities/event.js";
import { EventReader } from "../../event/domain/ports/event.reader.js";
import { RecurringEvent } from "../domain/entities/recurring-event.js";
import { RecurringEventNotFoundError } from "../domain/errors/recurring-errors.js";
import { RecurringEventReader } from "../domain/ports/recurring-event.reader.js";
import { RecurringChange } from "./recurring-change.js";
import type { RecurringPlanPayload } from "./recurring-choices.js";
import { recurringPreviewView } from "./recurring-preview.view.js";
import { RecurringDesk } from "./recurring-support.js";

export class PreviewRecurringChangeQuery {
  constructor(
    readonly id: string,
    readonly payload: RecurringPlanPayload,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Montre ce que le changement ferait à chaque date. Lit sans verrou, n'écrit rien. */
@QueryHandler(PreviewRecurringChangeQuery)
export class PreviewRecurringChangeHandler implements IQueryHandler<
  PreviewRecurringChangeQuery,
  FolieEventRecurringPreviewView
> {
  constructor(
    private readonly scopes: CompanyScopes,
    private readonly reader: RecurringEventReader,
    private readonly events: EventReader,
    private readonly change: RecurringChange,
    private readonly desk: RecurringDesk,
  ) {}

  async execute(query: PreviewRecurringChangeQuery): Promise<FolieEventRecurringPreviewView> {
    const { id, version, staffUserId } = query;
    const scope = await this.scopes.of(staffUserId);
    const record = await this.reader.one(id, scope);
    if (record === null) {
      throw new RecurringEventNotFoundError();
    }
    const recurring = RecurringEvent.rehydrate(record.recurring);
    const dates = (await this.events.datesOf(id, scope)).map(({ event }) => Event.rehydrate(event));
    const applied = await this.change.apply(recurring, () => Promise.resolve(dates), query, scope);
    return recurringPreviewView({
      version,
      effects: applied?.effects ?? [],
      calendar: recurring.calendar(),
      dates,
      today: this.desk.today(),
    });
  }
}
