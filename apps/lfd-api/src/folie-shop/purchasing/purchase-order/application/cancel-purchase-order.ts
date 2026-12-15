import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { PurchaseOrderRepository } from "../domain/ports/purchase-order.repository.js";
import { PURCHASE_ORDER_FACTS } from "../domain/purchase-order-facts.js";
import { ShippedOrderPieces } from "../domain/ports/shipped-order-pieces.js";
import { mutateOrder } from "./purchase-order-support.js";

export class CancelPurchaseOrderCommand {
  constructor(readonly orderId: string) {}
}

/**
 * Abandonne un brouillon, ou annule une commande passée (`plan-stock.md`,
 * § 4.3). Annuler une commande annulée ne fait rien. Une commande dont un
 * conteneur emporte une ligne ne s'annule pas : ce qu'ils emportent se lit
 * sous le verrou de la commande, que leurs lignes prennent aussi.
 */
@CommandHandler(CancelPurchaseOrderCommand)
export class CancelPurchaseOrderHandler implements ICommandHandler<
  CancelPurchaseOrderCommand,
  void
> {
  constructor(
    private readonly orders: PurchaseOrderRepository,
    private readonly shipped: ShippedOrderPieces,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: CancelPurchaseOrderCommand): Promise<void> {
    return this.uow.run(async () => {
      const { shipments } = await this.shipped.hold(command.orderId);
      await mutateOrder(
        { orders: this.orders, journal: this.journal, uow: this.uow },
        command.orderId,
        PURCHASE_ORDER_FACTS.cancelled,
        (order) => (order.cancel(shipments) ? {} : null),
      );
    });
  }
}
