import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { ShipmentRepository } from "../domain/ports/shipment.repository.js";
import { SHIPMENT_FACTS } from "../domain/shipment-facts.js";
import { mutateShipment } from "./shipment-support.js";

export class RecordShipmentDepartureCommand {
  constructor(
    readonly shipmentId: string,
    readonly departedOn: string,
  ) {}
}

/**
 * Constate le départ d'un conteneur (`plan-stock.md`, § 4.4). Le même jour
 * renvoyé ne s'écrit pas ; un autre jour le corrige.
 */
@CommandHandler(RecordShipmentDepartureCommand)
export class RecordShipmentDepartureHandler implements ICommandHandler<
  RecordShipmentDepartureCommand,
  void
> {
  constructor(
    private readonly shipments: ShipmentRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  execute(command: RecordShipmentDepartureCommand): Promise<void> {
    const today = instantToLocal(this.clock.now()).day;
    return mutateShipment(
      { shipments: this.shipments, journal: this.journal, uow: this.uow },
      command.shipmentId,
      SHIPMENT_FACTS.departed,
      (shipment) =>
        shipment.depart(command.departedOn, today) ? { departedOn: shipment.departedOn } : null,
    );
  }
}
