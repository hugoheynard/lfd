import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { LivePurchaseOrders } from "../../../purchase-order/domain/ports/live-purchase-orders.js";
import { OpenSupplyOrders } from "../../../supply-order/application/services/open-supply-orders.js";
import { EventNotFoundError } from "../../domain/errors/event-errors.js";
import { EventRepository } from "../../domain/ports/event.repository.js";
import { ArchiveEventOrderCommand } from "./archive-event-order.command.js";

/**
 * **Retirer une commande d'un événement** : elle sort du détail, sa ligne
 * reste. Un bon en vigueur ou une commande que l'atelier prépare la retient. Rejoué, le geste ne change rien.
 *
 * @sans-journal le bloc des événements n'a pas de journal : l'auteur du
 * dernier geste est gardé sur la ligne (`updated_by`).
 */
@CommandHandler(ArchiveEventOrderCommand)
export class ArchiveEventOrderHandler implements ICommandHandler<ArchiveEventOrderCommand, void> {
  constructor(
    private readonly events: EventRepository,
    private readonly purchaseOrders: LivePurchaseOrders,
    private readonly supplyOrders: OpenSupplyOrders,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: ArchiveEventOrderCommand): Promise<void> {
    const gesture = { by: command.staffUserId, at: this.clock.now() };
    await this.uow.run(async () => {
      const event = await this.events.load(command.eventId);
      if (event === null) {
        throw new EventNotFoundError(command.eventId);
      }
      const inForce = await this.purchaseOrders.ofOrder(command.orderId);
      const open = await this.supplyOrders.ofEvent(event.id);
      event.archiveOrder(command.orderId, gesture, inForce, open);
      await this.events.save(event);
    });
  }
}
