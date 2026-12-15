import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { ShipmentRepository } from "../domain/ports/shipment.repository.js";
import { SHIPMENT_FACTS } from "../domain/shipment-facts.js";
import { mutateShipment } from "./shipment-support.js";

export class ChangeShipmentEtaCommand {
  constructor(
    readonly shipmentId: string,
    readonly expectedArrivalOn: string,
  ) {}
}

/**
 * Change l'arrivée prévue d'un conteneur en chemin (`plan-stock.md`, § 4.4) :
 * chaque changement est un fait daté, avec l'ancienne date et la nouvelle.
 */
@CommandHandler(ChangeShipmentEtaCommand)
export class ChangeShipmentEtaHandler implements ICommandHandler<ChangeShipmentEtaCommand, void> {
  constructor(
    private readonly shipments: ShipmentRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: ChangeShipmentEtaCommand): Promise<void> {
    return mutateShipment(
      { shipments: this.shipments, journal: this.journal, uow: this.uow },
      command.shipmentId,
      SHIPMENT_FACTS.etaChanged,
      (shipment) => {
        const from = shipment.expectedArrivalOn;
        return shipment.changeExpectedArrival(command.expectedArrivalOn)
          ? { from, to: shipment.expectedArrivalOn }
          : null;
      },
    );
  }
}
