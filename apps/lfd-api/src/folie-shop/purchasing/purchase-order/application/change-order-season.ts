import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { OrderSeasons } from "../domain/ports/order-seasons.js";
import { PurchaseOrderRepository } from "../domain/ports/purchase-order.repository.js";
import { PURCHASE_ORDER_FACTS } from "../domain/purchase-order-facts.js";
import { requireOrder, saveOrder } from "./purchase-order-support.js";

export class ChangeOrderSeasonCommand {
  constructor(
    readonly orderId: string,
    /** `null` : la commande ne sert aucune saison. */
    readonly seasonId: string | null,
  ) {}
}

/**
 * Rattache un brouillon à une saison, ou l'en détache (`plan-stock.md`,
 * § 10.3 bis). Une fois la commande passée, elle pèse sur un budget : sa
 * saison ne change plus.
 */
@CommandHandler(ChangeOrderSeasonCommand)
export class ChangeOrderSeasonHandler implements ICommandHandler<ChangeOrderSeasonCommand, void> {
  constructor(
    private readonly orders: PurchaseOrderRepository,
    private readonly seasons: OrderSeasons,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute({ orderId, seasonId }: ChangeOrderSeasonCommand): Promise<void> {
    await this.uow.run(async () => {
      const order = await requireOrder(this.orders, orderId);
      const from = order.seasonId;
      if (!order.assignSeason(seasonId)) {
        return;
      }
      const to = seasonId === null ? null : await this.seasons.openCode(seasonId);
      await saveOrder(
        { orders: this.orders, journal: this.journal },
        order,
        PURCHASE_ORDER_FACTS.seasonChanged,
        { from: from === null ? null : await this.seasons.code(from), to },
      );
    });
  }
}
