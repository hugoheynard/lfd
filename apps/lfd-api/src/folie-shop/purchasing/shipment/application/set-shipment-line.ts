import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { OrderItemNotFoundError } from "../domain/errors/shipment-errors.js";
import { ShipmentRepository } from "../domain/ports/shipment.repository.js";
import { ShippableItemsHold } from "../domain/ports/shippable-items.js";
import { SHIPMENT_FACTS } from "../domain/shipment-facts.js";
import { mutateShipment } from "./shipment-support.js";

export class SetShipmentLineCommand {
  constructor(
    readonly shipmentId: string,
    readonly orderItemId: string,
    readonly pieces: number,
  ) {}
}

/**
 * Pose les pièces d'un article de commande dans un conteneur en chemin
 * (`plan-stock.md`, § 4.3, § 4.4), jamais plus que ce qui reste à expédier.
 * La commande est verrouillée avant le conteneur : deux conteneurs ne se
 * partagent pas deux fois le même reste.
 */
@CommandHandler(SetShipmentLineCommand)
export class SetShipmentLineHandler implements ICommandHandler<SetShipmentLineCommand, void> {
  constructor(
    private readonly shipments: ShipmentRepository,
    private readonly items: ShippableItemsHold,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: SetShipmentLineCommand): Promise<void> {
    const { shipmentId, orderItemId, pieces } = command;
    return this.uow.run(async () => {
      const held = await this.items.hold([orderItemId], shipmentId);
      const item = held.get(orderItemId);
      if (item === undefined) {
        throw new OrderItemNotFoundError(orderItemId);
      }
      await mutateShipment(
        { shipments: this.shipments, journal: this.journal, uow: this.uow },
        shipmentId,
        SHIPMENT_FACTS.lineSet,
        (shipment) =>
          shipment.setLine(item, pieces)
            ? { orderItemId, order: item.orderReference, sku: item.sku, pieces }
            : null,
      );
    });
  }
}
