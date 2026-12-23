import type { RetailSalesStateView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { EntitiesInService } from "../../../../../legal-entities/channels/readings/index.js";
import { RetailSalesStateReader } from "../../domain/ports/retail-sales-state.reader.js";
import { GetRetailSalesStateQuery } from "./get-retail-sales-state.query.js";

/** Les sociétés en service et leur date, puis les ventes à reprendre. */
@QueryHandler(GetRetailSalesStateQuery)
export class GetRetailSalesStateHandler implements IQueryHandler<
  GetRetailSalesStateQuery,
  RetailSalesStateView
> {
  constructor(
    private readonly entities: EntitiesInService,
    private readonly state: RetailSalesStateReader,
  ) {}

  async execute(): Promise<RetailSalesStateView> {
    const startsOn = await this.state.startsOn();
    const [entities, started, exported, unrecorded] = await Promise.all([
      this.entities.list(),
      this.state.entitiesWithSales(),
      this.state.entitiesWithLedgerExport(),
      this.state.unrecorded(startsOn),
    ]);
    return {
      entities: entities.map((entity) => ({
        legalEntityId: entity.id,
        name: entity.name,
        startsOn: startsOn.get(entity.id) ?? null,
        startLocked: started.has(entity.id),
        hasLedgerExport: exported.has(entity.id),
      })),
      unrecorded,
    };
  }
}
