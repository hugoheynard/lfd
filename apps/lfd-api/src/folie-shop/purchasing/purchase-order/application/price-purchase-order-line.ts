import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { PurchaseOrderRepository } from "../domain/ports/purchase-order.repository.js";
import { PURCHASE_ORDER_FACTS } from "../domain/purchase-order-facts.js";
import { mutateOrder } from "./purchase-order-support.js";

export class PricePurchaseOrderLineCommand {
  constructor(
    readonly orderId: string,
    readonly lineId: string,
    readonly unitPriceMinor: number,
  ) {}
}

/**
 * Pose le prix unitaire d'une ligne de brouillon, dans la devise de la
 * commande, en unité mineure (`plan-stock.md`, § 4.3, § 4.6). Le même prix
 * renvoyé ne s'écrit pas. Le fait ne porte pas le montant : le journal se lit
 * sans le droit de la valeur.
 */
@CommandHandler(PricePurchaseOrderLineCommand)
export class PricePurchaseOrderLineHandler implements ICommandHandler<
  PricePurchaseOrderLineCommand,
  void
> {
  constructor(
    private readonly orders: PurchaseOrderRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: PricePurchaseOrderLineCommand): Promise<void> {
    return mutateOrder(
      { orders: this.orders, journal: this.journal, uow: this.uow },
      command.orderId,
      PURCHASE_ORDER_FACTS.linePriced,
      (order) =>
        order.priceLine(command.lineId, command.unitPriceMinor) ? { lineId: command.lineId } : null,
    );
  }
}
