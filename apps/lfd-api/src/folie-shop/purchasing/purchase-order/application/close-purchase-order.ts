import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { PurchaseOrderRepository } from "../domain/ports/purchase-order.repository.js";
import { PURCHASE_ORDER_FACTS } from "../domain/purchase-order-facts.js";
import { mutateOrder } from "./purchase-order-support.js";

export class ClosePurchaseOrderCommand {
  constructor(readonly orderId: string) {}
}

/**
 * Solde une commande passée : « le reste ne viendra pas », et ce qui n'est
 * pas venu sort de l'à venir (`plan-stock.md`, § 4.3). Solder une commande
 * soldée ne fait rien.
 */
@CommandHandler(ClosePurchaseOrderCommand)
export class ClosePurchaseOrderHandler implements ICommandHandler<ClosePurchaseOrderCommand, void> {
  constructor(
    private readonly orders: PurchaseOrderRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: ClosePurchaseOrderCommand): Promise<void> {
    return mutateOrder(
      { orders: this.orders, journal: this.journal, uow: this.uow },
      command.orderId,
      PURCHASE_ORDER_FACTS.closed,
      (order) => (order.close() ? {} : null),
    );
  }
}
