import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../../platform/database/prisma.service.js";
import { OpenToBuy } from "../domain/entities/open-to-buy.js";
import { OpenToBuyRepository } from "../domain/ports/open-to-buy.repository.js";

/** Le budget se réécrit en entier : quelques dizaines de lignes, sous le verrou de la saison. */
@Injectable()
export class PrismaOpenToBuyRepository extends OpenToBuyRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(seasonId: string): Promise<OpenToBuy> {
    const [budgets, rates] = await Promise.all([
      this.prisma.folieShopSeasonBudget.findMany({ where: { seasonId } }),
      this.prisma.folieShopSeasonPlanRate.findMany({ where: { seasonId } }),
    ]);
    return OpenToBuy.rehydrate({
      seasonId,
      budgets: new Map(budgets.map((row) => [row.categoryId, Number(row.budgetCents)])),
      rates: new Map(rates.map((row) => [row.currencyCode, row.perEuroMicros])),
    });
  }

  async save(openToBuy: OpenToBuy): Promise<void> {
    const { seasonId, budgets, rates } = openToBuy.toPersistence();
    await this.prisma.folieShopSeasonBudget.deleteMany({ where: { seasonId } });
    await this.prisma.folieShopSeasonBudget.createMany({
      data: [...budgets].map(([categoryId, cents]) => ({
        seasonId,
        categoryId,
        budgetCents: BigInt(cents),
      })),
    });
    await this.prisma.folieShopSeasonPlanRate.deleteMany({ where: { seasonId } });
    await this.prisma.folieShopSeasonPlanRate.createMany({
      data: [...rates].map(([currencyCode, perEuroMicros]) => ({
        seasonId,
        currencyCode,
        perEuroMicros,
      })),
    });
  }
}
