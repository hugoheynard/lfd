import { instantToLocal } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { isLate, type ShipmentStatus } from "../domain/entities/shipment.js";
import { ShipmentReader, type ShipmentSummary } from "../domain/ports/shipment.reader.js";

/** Les conteneurs de ces états, la prochaine arrivée prévue d'abord, retard déduit. */
export class ListShipmentsQuery {
  constructor(readonly statuses: readonly ShipmentStatus[]) {}
}

@QueryHandler(ListShipmentsQuery)
export class ListShipmentsHandler implements IQueryHandler<
  ListShipmentsQuery,
  readonly ShipmentSummary[]
> {
  constructor(
    private readonly reader: ShipmentReader,
    private readonly clock: Clock,
  ) {}

  async execute(query: ListShipmentsQuery): Promise<readonly ShipmentSummary[]> {
    const today = instantToLocal(this.clock.now()).day;
    const records = await this.reader.list(query.statuses);
    return records.map((record) => ({ ...record, late: isLate(record, today) }));
  }
}
