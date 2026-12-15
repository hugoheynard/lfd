import { Injectable } from "@nestjs/common";

import { currentRequestContext } from "../../../../platform/context/request-context.store.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { CostVariances } from "../domain/ports/cost-variances.js";
import type { CostVariance, StockPostingSource } from "../domain/stock-posting-line.js";

/** Les écarts s'ajoutent, datés et signés comme les mouvements ; la base refuse le reste. */
@Injectable()
export class PrismaCostVariances extends CostVariances {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async add(
    source: StockPostingSource,
    variances: readonly CostVariance[],
    occurredAt: Date,
  ): Promise<void> {
    const actor = currentRequestContext()?.actor ?? { type: "system", id: null };
    await this.prisma.folieShopStockCostVariance.createMany({
      data: variances.map((variance) => ({
        ...variance,
        sourceType: source.type,
        sourceId: source.id,
        occurredAt,
        actorType: actor.type,
        actorId: actor.id,
      })),
    });
  }
}
