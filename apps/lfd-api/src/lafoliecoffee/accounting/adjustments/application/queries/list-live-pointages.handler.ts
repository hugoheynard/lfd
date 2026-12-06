import type { LivePointagesView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { LivePointagesReader } from "../../domain/ports/live-pointages.reader.js";
import { ListLivePointagesQuery } from "./list-live-pointages.query.js";

/**
 * Dit lesquelles de ces commandes sont pointées : une lecture pour toute la
 * page. Une commande dépointée, ou jamais pointée, est absente de la réponse.
 */
@QueryHandler(ListLivePointagesQuery)
export class ListLivePointagesHandler implements IQueryHandler<
  ListLivePointagesQuery,
  LivePointagesView
> {
  constructor(private readonly pointages: LivePointagesReader) {}

  async execute(query: ListLivePointagesQuery): Promise<LivePointagesView> {
    const live = await this.pointages.liveOf(query.orderIds);
    return {
      pointages: live.map((pointage) => ({
        orderId: pointage.orderId,
        pointedAt: pointage.pointedAt.toISOString(),
      })),
    };
  }
}
