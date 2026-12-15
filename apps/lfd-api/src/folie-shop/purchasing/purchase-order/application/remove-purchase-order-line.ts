import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { PurchaseOrderRepository } from "../domain/ports/purchase-order.repository.js";
import { PURCHASE_ORDER_FACTS } from "../domain/purchase-order-facts.js";
import { mutateOrder } from "./purchase-order-support.js";

export class RemovePurchaseOrderLineCommand {
  constructor(
    readonly orderId: string,
    readonly lineId: string,
  ) {}
}

/** Retire une ligne d'un brouillon ; une commande passée a figé ses lignes (`plan-stock.md`, § 4.3). */
@CommandHandler(RemovePurchaseOrderLineCommand)
export class RemovePurchaseOrderLineHandler implements ICommandHandler<
  RemovePurchaseOrderLineCommand,
  void
> {
  constructor(
    private readonly orders: PurchaseOrderRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: RemovePurchaseOrderLineCommand): Promise<void> {
    return mutateOrder(
      { orders: this.orders, journal: this.journal, uow: this.uow },
      command.orderId,
      PURCHASE_ORDER_FACTS.lineRemoved,
      (order) => {
        order.removeLine(command.lineId);
        return { lineId: command.lineId };
      },
    );
  }
}
