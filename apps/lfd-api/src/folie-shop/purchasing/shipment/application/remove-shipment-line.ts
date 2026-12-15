import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { ShipmentRepository } from "../domain/ports/shipment.repository.js";
import { SHIPMENT_FACTS } from "../domain/shipment-facts.js";
import { mutateShipment } from "./shipment-support.js";

export class RemoveShipmentLineCommand {
  constructor(
    readonly shipmentId: string,
    readonly orderItemId: string,
  ) {}
}

/**
 * Retire une ligne d'un conteneur en chemin : ses pièces reviennent au reste
 * à expédier de la commande (`plan-stock.md`, § 4.4).
 */
@CommandHandler(RemoveShipmentLineCommand)
export class RemoveShipmentLineHandler implements ICommandHandler<RemoveShipmentLineCommand, void> {
  constructor(
    private readonly shipments: ShipmentRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: RemoveShipmentLineCommand): Promise<void> {
    return mutateShipment(
      { shipments: this.shipments, journal: this.journal, uow: this.uow },
      command.shipmentId,
      SHIPMENT_FACTS.lineRemoved,
      (shipment) => {
        shipment.removeLine(command.orderItemId);
        return { orderItemId: command.orderItemId };
      },
    );
  }
}
