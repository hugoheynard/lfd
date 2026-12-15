import { instantToLocal } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { isLate } from "../domain/entities/shipment.js";
import { ShipmentNotFoundError } from "../domain/errors/shipment-errors.js";
import { ShipmentReader, type ShipmentView } from "../domain/ports/shipment.reader.js";

/** Un conteneur, ses lignes et ses cartons annoncés ; 404 s'il n'existe pas. */
export class GetShipmentQuery {
  constructor(readonly shipmentId: string) {}
}

@QueryHandler(GetShipmentQuery)
export class GetShipmentHandler implements IQueryHandler<GetShipmentQuery, ShipmentView> {
  constructor(
    private readonly reader: ShipmentReader,
    private readonly clock: Clock,
  ) {}

  async execute(query: GetShipmentQuery): Promise<ShipmentView> {
    const detail = await this.reader.one(query.shipmentId);
    if (detail === null) {
      throw new ShipmentNotFoundError(query.shipmentId);
    }
    return { ...detail, late: isLate(detail, instantToLocal(this.clock.now()).day) };
  }
}
