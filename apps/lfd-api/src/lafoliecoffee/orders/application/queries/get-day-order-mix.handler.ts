import type { DayOrderMixView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { DayOrderMixReader } from "../../domain/ports/day-order-mix.reader.js";
import { dayOrderMixOf } from "../../domain/services/day-order-mix.js";
import { GetDayOrderMixQuery } from "./get-day-order-mix.query.js";

/** Lit les commandes du jour et les range par le service pur `dayOrderMixOf`. */
@QueryHandler(GetDayOrderMixQuery)
export class GetDayOrderMixHandler implements IQueryHandler<GetDayOrderMixQuery, DayOrderMixView> {
  constructor(private readonly reader: DayOrderMixReader) {}

  async execute(query: GetDayOrderMixQuery): Promise<DayOrderMixView> {
    return dayOrderMixOf(query.day, await this.reader.entriesFor(query.day));
  }
}
