import type { RegularAbsenteesView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { OrderRhythmReader } from "../../domain/ports/order-rhythm.reader.js";
import { regularAbsenteesOf, rhythmWindow } from "../../domain/services/regular-absentees.js";
import { GetRegularAbsenteesQuery } from "./get-regular-absentees.query.js";

/** Lit la fenêtre et le jour visé, puis laisse le service pur trancher. */
@QueryHandler(GetRegularAbsenteesQuery)
export class GetRegularAbsenteesHandler implements IQueryHandler<
  GetRegularAbsenteesQuery,
  RegularAbsenteesView
> {
  constructor(private readonly reader: OrderRhythmReader) {}

  async execute(query: GetRegularAbsenteesQuery): Promise<RegularAbsenteesView> {
    const window = rhythmWindow(query.day, query.weeks);
    const [history, orderedFor] = await Promise.all([
      this.reader.orderedDaysBetween(window.from, window.to),
      this.reader.companiesOrderedFor(query.day),
    ]);
    const rule = { minDaysPerWeek: query.minDaysPerWeek, weeks: query.weeks };
    return { date: query.day, ...rule, ...regularAbsenteesOf(history, orderedFor, rule) };
  }
}
