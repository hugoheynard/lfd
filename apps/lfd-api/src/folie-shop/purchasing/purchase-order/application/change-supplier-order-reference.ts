import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { PurchaseOrderRepository } from "../domain/ports/purchase-order.repository.js";
import { PURCHASE_ORDER_FACTS } from "../domain/purchase-order-facts.js";
import { mutateOrder } from "./purchase-order-support.js";

export class ChangeSupplierOrderReferenceCommand {
  constructor(
    readonly orderId: string,
    readonly supplierReference: string | null,
  ) {}
}

/** Pose, corrige ou efface la référence que le fournisseur donne à la commande. */
@CommandHandler(ChangeSupplierOrderReferenceCommand)
export class ChangeSupplierOrderReferenceHandler implements ICommandHandler<
  ChangeSupplierOrderReferenceCommand,
  void
> {
  constructor(
    private readonly orders: PurchaseOrderRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: ChangeSupplierOrderReferenceCommand): Promise<void> {
    return mutateOrder(
      { orders: this.orders, journal: this.journal, uow: this.uow },
      command.orderId,
      PURCHASE_ORDER_FACTS.supplierReferenceChanged,
      (order) => {
        const from = order.supplierReference;
        return order.changeSupplierReference(command.supplierReference)
          ? { from, to: order.supplierReference }
          : null;
      },
    );
  }
}
