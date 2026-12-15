import { instantToLocal } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type Labelled,
  type WithLabelled,
} from "../../../catalogue/channels/index.js";
import { Clock } from "../../../../platform/time/clock.js";
import { isLate } from "../domain/entities/shipment.js";
import { ShipmentNotFoundError } from "../domain/errors/shipment-errors.js";
import {
  ShipmentReader,
  type AnnouncedCartonView,
  type PackingListView,
  type ShipmentLineView,
  type ShipmentView,
} from "../domain/ports/shipment.reader.js";

/** Un conteneur, chaque article de ses lignes et de ses cartons nommé. */
export type NamedShipmentView = Omit<ShipmentView, "lines" | "packingLists"> & {
  readonly lines: readonly Labelled<ShipmentLineView>[];
  readonly packingLists: readonly (Omit<PackingListView, "cartons"> & {
    readonly cartons: readonly WithLabelled<AnnouncedCartonView, "lines">[];
  })[];
};

/** Un conteneur, ses lignes et ses cartons annoncés ; 404 s'il n'existe pas. */
export class GetShipmentQuery {
  constructor(readonly shipmentId: string) {}
}

@QueryHandler(GetShipmentQuery)
export class GetShipmentHandler implements IQueryHandler<GetShipmentQuery, NamedShipmentView> {
  constructor(
    private readonly reader: ShipmentReader,
    private readonly clock: Clock,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute(query: GetShipmentQuery): Promise<NamedShipmentView> {
    const detail = await this.reader.one(query.shipmentId);
    if (detail === null) {
      throw new ShipmentNotFoundError(query.shipmentId);
    }
    const announced = detail.packingLists.flatMap(({ cartons }) => cartons);
    const label = await articleLabeller(this.catalogue, [
      ...detail.lines,
      ...announced.flatMap(({ lines }) => lines),
    ]);
    return {
      ...detail,
      late: isLate(detail, instantToLocal(this.clock.now()).day),
      lines: detail.lines.map(label),
      packingLists: detail.packingLists.map((list) => ({
        ...list,
        cartons: list.cartons.map((carton) => ({ ...carton, lines: carton.lines.map(label) })),
      })),
    };
  }
}
