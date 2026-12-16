import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { requireSupplier } from "../../supplier/application/supplier-support.js";
import { SupplierRepository } from "../../supplier/domain/ports/supplier.repository.js";
import { PurchaseOrderRepository } from "../domain/ports/purchase-order.repository.js";
import { SeasonBudgetGate } from "../domain/ports/season-budget.gate.js";
import { PURCHASE_ORDER_FACTS } from "../domain/purchase-order-facts.js";
import { requireOrder, saveOrder } from "./purchase-order-support.js";

export class PlacePurchaseOrderCommand {
  constructor(readonly orderId: string) {}
}

/**
 * Passe une commande : ses lignes et ses prix se figent (`plan-stock.md`,
 * § 4.3). Elle a au moins une ligne, et chaque ligne son prix. Si elle dépasse
 * le budget de sa saison (§ 10.3 bis), il faut qu'une personne qui voit les
 * montants l'ait accepté : passer la commande n'accepte rien. Passer une commande passée ne fait rien.
 */
@CommandHandler(PlacePurchaseOrderCommand)
export class PlacePurchaseOrderHandler implements ICommandHandler<PlacePurchaseOrderCommand, void> {
  constructor(
    private readonly orders: PurchaseOrderRepository,
    private readonly suppliers: SupplierRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
    private readonly budget: SeasonBudgetGate,
  ) {}

  async execute(command: PlacePurchaseOrderCommand): Promise<void> {
    await this.uow.run(async () => {
      const order = await requireOrder(this.orders, command.orderId);
      if (!order.place(this.clock.now())) {
        return;
      }
      await this.budget.clear(order);
      const supplier = await requireSupplier(this.suppliers, order.supplierId);
      await saveOrder(
        { orders: this.orders, journal: this.journal },
        order,
        PURCHASE_ORDER_FACTS.placed,
        {
          supplierId: supplier.id,
          supplier: supplier.name,
          pieces: order.pieces,
        },
      );
    });
  }
}
