import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { ShipmentRepository } from "../domain/ports/shipment.repository.js";
import { SHIPMENT_FACTS } from "../domain/shipment-facts.js";
import { mutateShipment } from "./shipment-support.js";

export class RecordShipmentArrivalCommand {
  constructor(
    readonly shipmentId: string,
    readonly arrivedOn: string,
  ) {}
}

/**
 * Constate l'arrivée au dépôt d'un conteneur en route (`plan-stock.md`,
 * § 4.4). Il ne bouge pas le stock : c'est la réception qui le fera.
 */
@CommandHandler(RecordShipmentArrivalCommand)
export class RecordShipmentArrivalHandler implements ICommandHandler<
  RecordShipmentArrivalCommand,
  void
> {
  constructor(
    private readonly shipments: ShipmentRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  execute(command: RecordShipmentArrivalCommand): Promise<void> {
    const today = instantToLocal(this.clock.now()).day;
    return mutateShipment(
      { shipments: this.shipments, journal: this.journal, uow: this.uow },
      command.shipmentId,
      SHIPMENT_FACTS.arrived,
      (shipment) =>
        shipment.arrive(command.arrivedOn, today) ? { arrivedOn: shipment.arrivedOn } : null,
    );
  }
}
