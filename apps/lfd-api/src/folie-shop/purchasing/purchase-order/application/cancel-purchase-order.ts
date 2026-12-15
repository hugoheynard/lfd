import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { PurchaseOrderRepository } from "../domain/ports/purchase-order.repository.js";
import { PURCHASE_ORDER_FACTS } from "../domain/purchase-order-facts.js";
import { mutateOrder } from "./purchase-order-support.js";

export class CancelPurchaseOrderCommand {
  constructor(readonly orderId: string) {}
}

/**
 * Abandonne un brouillon, ou annule une commande passée (`plan-stock.md`,
 * § 4.3). Annuler une commande annulée ne fait rien. Le refus d'annuler une
 * commande dont un conteneur emporte une ligne vient avec les conteneurs (S4).
 */
@CommandHandler(CancelPurchaseOrderCommand)
export class CancelPurchaseOrderHandler implements ICommandHandler<
  CancelPurchaseOrderCommand,
  void
> {
  constructor(
    private readonly orders: PurchaseOrderRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: CancelPurchaseOrderCommand): Promise<void> {
    return mutateOrder(
      { orders: this.orders, journal: this.journal, uow: this.uow },
      command.orderId,
      PURCHASE_ORDER_FACTS.cancelled,
      (order) => (order.cancel() ? {} : null),
    );
  }
}
