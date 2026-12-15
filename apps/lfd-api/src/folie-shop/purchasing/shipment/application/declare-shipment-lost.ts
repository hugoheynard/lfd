import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { ShipmentRepository } from "../domain/ports/shipment.repository.js";
import { SHIPMENT_FACTS } from "../domain/shipment-facts.js";
import { mutateShipment } from "./shipment-support.js";

export class DeclareShipmentLostCommand {
  constructor(readonly shipmentId: string) {}
}

/**
 * Déclare perdu un conteneur en route (sinistre, saisie) : ses lignes sont
 * rendues au reste à expédier de leurs commandes (`plan-stock.md`, § 4.4).
 */
@CommandHandler(DeclareShipmentLostCommand)
export class DeclareShipmentLostHandler implements ICommandHandler<
  DeclareShipmentLostCommand,
  void
> {
  constructor(
    private readonly shipments: ShipmentRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: DeclareShipmentLostCommand): Promise<void> {
    return mutateShipment(
      { shipments: this.shipments, journal: this.journal, uow: this.uow },
      command.shipmentId,
      SHIPMENT_FACTS.lost,
      (shipment) => (shipment.declareLost() ? {} : null),
    );
  }
}
