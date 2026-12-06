import { addDays } from "@lfd/contracts";
import { type PointageDayView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { PointageClosuresReading } from "../services/pointage-closures-reading.js";
import { GetPointageDayQuery } from "./get-pointage-day.query.js";
import { POINTAGE_DAY_MAX_CLOSURES, windowForReceipts } from "./pointage-day-window.js";
import { closuresOfDay } from "./pointage-days.view.js";

/**
 * **Un jour de la vue par jour** (`le-pointage-et-les-rattrapages.md`,
 * « La vue par jour ») : les clôtures qui prendront les bons reçus ce jour,
 * chacune réduite à ces bons — la forme de la vue par clôture, pour que
 * l'écran y pointe avec les mêmes gestes.
 *
 * @throws {LegalEntityNotFoundError} l'entité n'existe pas.
 * @throws {PointageWindowInvalidError} le jour ne se lit pas.
 */
@QueryHandler(GetPointageDayQuery)
export class GetPointageDayHandler implements IQueryHandler<GetPointageDayQuery, PointageDayView> {
  constructor(private readonly reading: PointageClosuresReading) {}

  async execute(query: GetPointageDayQuery): Promise<PointageDayView> {
    const window = windowForReceipts(query.day, addDays(query.day, 1));
    const view = await this.reading.read(
      query.legalEntityId,
      window.from,
      window.to,
      POINTAGE_DAY_MAX_CLOSURES,
    );
    return { ...view, day: query.day, closures: closuresOfDay(view.closures, query.day) };
  }
}
