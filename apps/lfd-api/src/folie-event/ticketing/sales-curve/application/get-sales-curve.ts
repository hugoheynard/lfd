import type { FolieEventSalesCurveView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyWalls, EventTicketTypes } from "../../../programme/channels/index.js";
import { SalesCurveEventNotFoundError } from "../domain/sales-curve-errors.js";
import { SalesCurveReader, type DailySales } from "../domain/ports/sales-curve.reader.js";

export class GetSalesCurveQuery {
  constructor(
    readonly eventId: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **La courbe des ventes d'un événement**, tarif par tarif : ceux de
 * l'événement dans leur ordre, puis les archivés qui ont vendu. Un tarif sans
 * vente y est, vide.
 */
@QueryHandler(GetSalesCurveQuery)
export class GetSalesCurveHandler implements IQueryHandler<
  GetSalesCurveQuery,
  FolieEventSalesCurveView
> {
  constructor(
    private readonly walls: CompanyWalls,
    private readonly events: EventTicketTypes,
    private readonly reader: SalesCurveReader,
  ) {}

  /** @throws {SalesCurveEventNotFoundError} l'événement n'existe pas, ou est hors du mur. */
  async execute({ eventId, staffUserId }: GetSalesCurveQuery): Promise<FolieEventSalesCurveView> {
    const wall = await this.walls.of(staffUserId);
    const event = await this.events.of(eventId, wall.legalEntityIds);
    if (event === null) {
      throw new SalesCurveEventNotFoundError();
    }
    const sales = await this.reader.of(event.eventId, event.legalEntityId);
    const names = new Map(event.ticketTypes.map(({ id, name }) => [id, name]));
    for (const { ticketTypeId, printedName } of sales) {
      if (!names.has(ticketTypeId)) {
        names.set(ticketTypeId, printedName);
      }
    }
    return {
      ticketTypes: [...names].map(([id, name]) => ({ id, name, days: daysOf(sales, id) })),
    };
  }
}

function daysOf(sales: readonly DailySales[], ticketTypeId: string) {
  return sales
    .filter((sale) => sale.ticketTypeId === ticketTypeId)
    .map(({ day, count }) => ({ day, count }));
}
