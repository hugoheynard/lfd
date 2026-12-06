import type { PointageMonthView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { PointageClosuresReading } from "../services/pointage-closures-reading.js";
import { ListPointageDaysQuery } from "./list-pointage-days.query.js";
import {
  nextMonthStart,
  POINTAGE_DAY_MAX_CLOSURES,
  windowForReceipts,
} from "./pointage-day-window.js";
import { daysOfMonth } from "./pointage-days.view.js";

/**
 * **Le calendrier de la vue par jour** (`le-pointage-et-les-rattrapages.md`,
 * « La vue par jour ») : pour chaque jour du mois qui a des bons pas encore
 * facturés, « entièrement pointé » ou « à pointer ». Une seule lecture des
 * clôtures qui prennent les bons du mois — jamais une par jour.
 *
 * @throws {LegalEntityNotFoundError} l'entité n'existe pas.
 */
@QueryHandler(ListPointageDaysQuery)
export class ListPointageDaysHandler implements IQueryHandler<
  ListPointageDaysQuery,
  PointageMonthView
> {
  constructor(private readonly reading: PointageClosuresReading) {}

  async execute(query: ListPointageDaysQuery): Promise<PointageMonthView> {
    const window = windowForReceipts(`${query.month}-01`, nextMonthStart(query.month));
    const view = await this.reading.read(
      query.legalEntityId,
      window.from,
      window.to,
      POINTAGE_DAY_MAX_CLOSURES,
    );
    return {
      entityId: query.legalEntityId,
      month: query.month,
      days: daysOfMonth(view, query.month),
      truncated: view.truncated,
    };
  }
}
