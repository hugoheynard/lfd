import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../../platform/database/prisma.service.js";
import { BudgetAcceptance } from "../domain/entities/budget-acceptance.js";
import { BudgetAcceptances } from "../domain/ports/budget-acceptances.js";

@Injectable()
export class PrismaBudgetAcceptances extends BudgetAcceptances {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async latestFor(orderId: string): Promise<BudgetAcceptance | null> {
    const row = await this.prisma.folieShopOrderBudgetAcceptance.findFirst({
      where: { orderId },
      include: {
        lines: {
          include: { uncounted: { orderBy: { currencyCode: "asc" } } },
          orderBy: { categoryId: "asc" },
        },
      },
      orderBy: [{ acceptedAt: "desc" }, { id: "desc" }],
    });
    if (row === null) {
      return null;
    }
    const { lines, ...head } = row;
    return BudgetAcceptance.rehydrate({
      ...head,
      categories: lines.map((line) => ({
        categoryId: line.categoryId,
        budgetCents: Number(line.budgetCents),
        engagedCents: Number(line.engagedCents),
        receivedCents: Number(line.receivedCents),
        orderCents: Number(line.orderCents),
        overrunCents: line.overrunCents === null ? null : Number(line.overrunCents),
        uncounted: line.uncounted.map(({ currencyCode, amountMinor }) => ({
          currencyCode,
          amountMinor: Number(amountMinor),
        })),
      })),
    });
  }

  async record(acceptance: BudgetAcceptance): Promise<void> {
    const { categories, ...head } = acceptance.toPersistence();
    await this.prisma.folieShopOrderBudgetAcceptance.create({ data: head });
    await this.prisma.folieShopOrderBudgetAcceptanceLine.createMany({
      data: categories.map(({ categoryId, overrunCents, ...amounts }) => ({
        acceptanceId: head.id,
        categoryId,
        budgetCents: BigInt(amounts.budgetCents),
        engagedCents: BigInt(amounts.engagedCents),
        receivedCents: BigInt(amounts.receivedCents),
        orderCents: BigInt(amounts.orderCents),
        overrunCents: overrunCents === null ? null : BigInt(overrunCents),
      })),
    });
    await this.prisma.folieShopOrderBudgetAcceptanceUncounted.createMany({
      data: categories.flatMap(({ categoryId, uncounted }) =>
        uncounted.map(({ currencyCode, amountMinor }) => ({
          acceptanceId: head.id,
          categoryId,
          currencyCode,
          amountMinor: BigInt(amountMinor),
        })),
      ),
    });
  }
}
