import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { EventPickupPoints } from "../../../channels/commerce/index.js";
import { OpenSupplyOrders } from "../../../supply-order/application/services/open-supply-orders.js";
import { EventNotFoundError } from "../../domain/errors/event-errors.js";
import { EventRepository } from "../../domain/ports/event.repository.js";
import { orderDetailsFrom } from "./event-order-request.js";
import { ReviseEventOrderCommand } from "./revise-event-order.command.js";

/**
 * **Modifier une commande d'un événement.** Le point se lit au commerce avant
 * la transaction : elle ne tient que l'écriture.
 *
 * @sans-journal le bloc des événements n'a pas de journal : l'auteur du
 * dernier geste est gardé sur la ligne (`updated_by`).
 */
@CommandHandler(ReviseEventOrderCommand)
export class ReviseEventOrderHandler implements ICommandHandler<ReviseEventOrderCommand, void> {
  constructor(
    private readonly events: EventRepository,
    private readonly pickupPoints: EventPickupPoints,
    private readonly supplyOrders: OpenSupplyOrders,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: ReviseEventOrderCommand): Promise<void> {
    const details = await orderDetailsFrom(command.order, this.pickupPoints);
    const gesture = { by: command.staffUserId, at: this.clock.now() };
    await this.uow.run(async () => {
      const event = await this.events.load(command.eventId);
      if (event === null) {
        throw new EventNotFoundError(command.eventId);
      }
      const open = await this.supplyOrders.ofEvent(event.id);
      event.reviseOrder(command.orderId, details, gesture, open);
      await this.events.save(event);
    });
  }
}
