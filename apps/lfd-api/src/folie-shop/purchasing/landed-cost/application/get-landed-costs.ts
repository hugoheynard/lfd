import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ShipmentNotFoundError } from "../../shipment/domain/errors/shipment-errors.js";
import { LandedCostsReader, type LandedCostsView } from "../domain/ports/landed-costs.reader.js";

/** Les frais d'approche d'un conteneur et leur total ; 404 s'il n'existe pas. */
export class GetLandedCostsQuery {
  constructor(readonly shipmentId: string) {}
}

@QueryHandler(GetLandedCostsQuery)
export class GetLandedCostsHandler implements IQueryHandler<GetLandedCostsQuery, LandedCostsView> {
  constructor(private readonly reader: LandedCostsReader) {}

  async execute(query: GetLandedCostsQuery): Promise<LandedCostsView> {
    const view = await this.reader.of(query.shipmentId);
    if (view === null) {
      throw new ShipmentNotFoundError(query.shipmentId);
    }
    return view;
  }
}
