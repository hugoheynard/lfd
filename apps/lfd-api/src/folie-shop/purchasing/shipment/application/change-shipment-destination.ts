import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { ActiveWarehousesReader } from "../../../stock/channels/index.js";
import { ShipmentRepository } from "../domain/ports/shipment.repository.js";
import { SHIPMENT_FACTS } from "../domain/shipment-facts.js";
import { destinationOf, mutateShipment } from "./shipment-support.js";

export class ChangeShipmentDestinationCommand {
  constructor(
    readonly shipmentId: string,
    readonly destinationLocationId: string,
  ) {}
}

/**
 * Change l'entrepôt de destination d'un conteneur en chemin (`plan-stock.md`,
 * § 4.4) : ce qu'il emporte devient l'à venir du nouvel entrepôt, lu en
 * service par la porte du stock.
 */
@CommandHandler(ChangeShipmentDestinationCommand)
export class ChangeShipmentDestinationHandler implements ICommandHandler<
  ChangeShipmentDestinationCommand,
  void
> {
  constructor(
    private readonly shipments: ShipmentRepository,
    private readonly warehouses: ActiveWarehousesReader,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: ChangeShipmentDestinationCommand): Promise<void> {
    const destination = await destinationOf(this.warehouses, command.destinationLocationId);
    await mutateShipment(
      { shipments: this.shipments, journal: this.journal, uow: this.uow },
      command.shipmentId,
      SHIPMENT_FACTS.destinationChanged,
      (shipment) => {
        const from = shipment.destinationLocationId;
        return shipment.changeDestination(destination) ? { from, to: destination.id } : null;
      },
    );
  }
}
