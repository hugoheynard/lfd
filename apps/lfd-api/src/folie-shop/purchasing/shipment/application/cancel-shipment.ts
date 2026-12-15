import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { ShipmentRepository } from "../domain/ports/shipment.repository.js";
import { SHIPMENT_FACTS } from "../domain/shipment-facts.js";
import { mutateShipment } from "./shipment-support.js";

export class CancelShipmentCommand {
  constructor(readonly shipmentId: string) {}
}

/**
 * Annule un conteneur prévu : ses lignes sont rendues au reste à expédier de
 * leurs commandes (`plan-stock.md`, § 4.4). Annuler deux fois ne fait rien.
 */
@CommandHandler(CancelShipmentCommand)
export class CancelShipmentHandler implements ICommandHandler<CancelShipmentCommand, void> {
  constructor(
    private readonly shipments: ShipmentRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: CancelShipmentCommand): Promise<void> {
    return mutateShipment(
      { shipments: this.shipments, journal: this.journal, uow: this.uow },
      command.shipmentId,
      SHIPMENT_FACTS.cancelled,
      (shipment) => (shipment.cancel() ? {} : null),
    );
  }
}
