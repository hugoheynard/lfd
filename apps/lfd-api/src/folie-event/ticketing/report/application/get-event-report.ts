import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyWalls, OfferQuotas } from "../../../programme/channels/index.js";
import { eventReportOf } from "../domain/event-report.js";
import { EventReportReader } from "../domain/ports/event-report.reader.js";
import { ReportEventNotFoundError } from "../domain/report-errors.js";
import type { FolieEventReportView } from "./event-report.views.js";

export class GetEventReportQuery {
  constructor(
    readonly eventId: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Le bilan d'un événement** (`plan-e5.md`, § 6.5) : vendus, offerts,
 * gratuits, réémis, présents, et la recette par taux. Un événement sans
 * billet a un bilan à zéro ; un événement inconnu ou hors du mur répond 404.
 */
@QueryHandler(GetEventReportQuery)
export class GetEventReportHandler implements IQueryHandler<
  GetEventReportQuery,
  FolieEventReportView
> {
  constructor(
    private readonly walls: CompanyWalls,
    private readonly events: OfferQuotas,
    private readonly reader: EventReportReader,
  ) {}

  /** @throws {ReportEventNotFoundError} l'événement n'existe pas, ou est hors du mur. */
  async execute({ eventId, staffUserId }: GetEventReportQuery): Promise<FolieEventReportView> {
    const wall = await this.walls.of(staffUserId);
    const event = await this.events.of(eventId, wall.legalEntityIds);
    if (event === null) {
      throw new ReportEventNotFoundError();
    }
    return eventReportOf(await this.reader.of(event.eventId, event.legalEntityId));
  }
}
