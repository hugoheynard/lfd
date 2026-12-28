import type { FolieEventRecurringEventView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyScopes } from "../../access/domain/ports/company-scopes.js";
import { RecurringEventNotFoundError } from "../domain/errors/recurring-errors.js";
import { RecurringEventReader } from "../domain/ports/recurring-event.reader.js";
import { recurringEventView } from "./recurring-event.views.js";

export class GetRecurringEventQuery {
  constructor(
    readonly id: string,
    readonly staffUserId: string,
  ) {}
}

/** Le rendez-vous ; hors de ses sociétés, il répond comme s'il n'existait pas. */
@QueryHandler(GetRecurringEventQuery)
export class GetRecurringEventHandler implements IQueryHandler<
  GetRecurringEventQuery,
  FolieEventRecurringEventView
> {
  constructor(
    private readonly scopes: CompanyScopes,
    private readonly reader: RecurringEventReader,
  ) {}

  async execute({
    id,
    staffUserId,
  }: GetRecurringEventQuery): Promise<FolieEventRecurringEventView> {
    const record = await this.reader.one(id, await this.scopes.of(staffUserId));
    if (record === null) {
      throw new RecurringEventNotFoundError();
    }
    return recurringEventView(record);
  }
}
