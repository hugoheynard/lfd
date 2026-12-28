import type { FolieEventEventView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyScopes } from "../../access/domain/ports/company-scopes.js";
import { EventAttendances } from "../../spaces/application/event-attendances.js";
import { EventNotFoundError } from "../domain/errors/event-errors.js";
import { EventReader } from "../domain/ports/event.reader.js";
import { eventView } from "./event.views.js";

export class GetEventQuery {
  constructor(
    readonly id: string,
    readonly staffUserId: string,
  ) {}
}

/** L'événement ; hors de ses sociétés, il répond comme s'il n'existait pas. */
@QueryHandler(GetEventQuery)
export class GetEventHandler implements IQueryHandler<GetEventQuery, FolieEventEventView> {
  constructor(
    private readonly scopes: CompanyScopes,
    private readonly reader: EventReader,
    private readonly attendances: EventAttendances,
  ) {}

  async execute(query: GetEventQuery): Promise<FolieEventEventView> {
    const record = await this.reader.one(query.id, await this.scopes.of(query.staffUserId));
    if (record === null) {
      throw new EventNotFoundError();
    }
    const { event, venue } = record;
    const attendance = venue === null ? null : await this.attendances.of(event, venue);
    return eventView(record, attendance?.max ?? null);
  }
}
