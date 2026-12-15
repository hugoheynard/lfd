import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { ShipmentRepository } from "../domain/ports/shipment.repository.js";
import { SHIPMENT_FACTS } from "../domain/shipment-facts.js";
import { mutateShipment } from "./shipment-support.js";

export class ChangeShipmentDetailsCommand {
  constructor(
    readonly shipmentId: string,
    readonly reference: string,
    readonly carrier: string | null,
  ) {}
}

/**
 * Corrige la référence et le transporteur d'un conteneur (`plan-stock.md`,
 * § 4.4) : le numéro définitif arrive souvent après la réservation.
 */
@CommandHandler(ChangeShipmentDetailsCommand)
export class ChangeShipmentDetailsHandler implements ICommandHandler<
  ChangeShipmentDetailsCommand,
  void
> {
  constructor(
    private readonly shipments: ShipmentRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: ChangeShipmentDetailsCommand): Promise<void> {
    return mutateShipment(
      { shipments: this.shipments, journal: this.journal, uow: this.uow },
      command.shipmentId,
      SHIPMENT_FACTS.detailsChanged,
      (shipment) => (shipment.changeDetails(command) ? {} : null),
    );
  }
}
