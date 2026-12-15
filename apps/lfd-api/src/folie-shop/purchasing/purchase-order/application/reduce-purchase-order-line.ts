import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { PurchaseOrderRepository } from "../domain/ports/purchase-order.repository.js";
import { ShippedOrderPieces } from "../domain/ports/shipped-order-pieces.js";
import { PURCHASE_ORDER_FACTS } from "../domain/purchase-order-facts.js";
import { mutateOrder } from "./purchase-order-support.js";

export class ReducePurchaseOrderLineCommand {
  constructor(
    readonly orderId: string,
    readonly lineId: string,
    readonly sku: string,
    readonly pieces: number,
  ) {}
}

/**
 * Réduit la quantité d'un SKU d'une commande passée, « le fournisseur ne
 * livrera que 80 » (`plan-stock.md`, § 4.3) : jamais sous ce qui est en
 * conteneur, lu sous le verrou de la commande. La même quantité renvoyée ne
 * s'écrit pas.
 */
@CommandHandler(ReducePurchaseOrderLineCommand)
export class ReducePurchaseOrderLineHandler implements ICommandHandler<
  ReducePurchaseOrderLineCommand,
  void
> {
  constructor(
    private readonly orders: PurchaseOrderRepository,
    private readonly shipped: ShippedOrderPieces,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: ReducePurchaseOrderLineCommand): Promise<void> {
    const { orderId, lineId, sku, pieces } = command;
    return this.uow.run(async () => {
      const shipped = await this.shipped.hold(orderId);
      await mutateOrder(
        { orders: this.orders, journal: this.journal, uow: this.uow },
        orderId,
        PURCHASE_ORDER_FACTS.lineReduced,
        (order) => {
          const from = order.reduceLine(lineId, { sku, pieces, shipped: shipped.pieces });
          return from === null ? null : { lineId, sku, from, to: pieces };
        },
      );
    });
  }
}
