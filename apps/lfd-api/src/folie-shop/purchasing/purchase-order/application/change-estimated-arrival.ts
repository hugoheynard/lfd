import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { PurchaseOrderRepository } from "../domain/ports/purchase-order.repository.js";
import { PURCHASE_ORDER_FACTS } from "../domain/purchase-order-facts.js";
import { mutateOrder } from "./purchase-order-support.js";

export class ChangeEstimatedArrivalCommand {
  constructor(
    readonly orderId: string,
    readonly estimatedArrivalOn: string,
  ) {}
}

/**
 * Corrige la date d'arrivée estimée d'une commande en brouillon ou passée
 * (`plan-stock.md`, § 4.3). La même date renvoyée ne s'écrit pas.
 */
@CommandHandler(ChangeEstimatedArrivalCommand)
export class ChangeEstimatedArrivalHandler implements ICommandHandler<
  ChangeEstimatedArrivalCommand,
  void
> {
  constructor(
    private readonly orders: PurchaseOrderRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: ChangeEstimatedArrivalCommand): Promise<void> {
    return mutateOrder(
      { orders: this.orders, journal: this.journal, uow: this.uow },
      command.orderId,
      PURCHASE_ORDER_FACTS.estimatedArrivalChanged,
      (order) => {
        const from = order.estimatedArrivalOn;
        return order.changeEstimatedArrival(command.estimatedArrivalOn)
          ? { from, to: order.estimatedArrivalOn }
          : null;
      },
    );
  }
}
