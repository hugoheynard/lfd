import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { KitHoldingsReader, type KitHoldings } from "../domain/ports/kit-holdings.reader.js";

const NAMED = { location: { select: { name: true } } } as const;

/** Cinq requêtes, dans le stock seulement. */
@Injectable()
export class PrismaKitHoldingsReader extends KitHoldingsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(sku: string): Promise<KitHoldings> {
    const [held, rules, gaps, quotas] = await Promise.all([
      this.prisma.folieShopStockAllocation.findMany({
        where: { itemRef: sku, onHand: { gt: 0 } },
        orderBy: { locationId: "asc" },
      }),
      this.prisma.folieShopStockReplenishmentRule.findMany({
        where: { itemRef: sku, withdrawnAt: null },
        select: NAMED,
      }),
      this.prisma.folieShopStockDiscrepancy.findMany({
        where: { itemRef: sku, closedAt: null },
        select: NAMED,
      }),
      this.prisma.folieShopStockPreorderQuota.findMany({
        where: { itemRef: sku, cap: { gt: 0 } },
        select: NAMED,
      }),
    ]);
    const names = await this.prisma.folieShopStockLocation.findMany({
      where: { id: { in: held.map(({ locationId }) => locationId) } },
      select: { id: true, name: true },
    });
    const nameOf = new Map(names.map(({ id, name }) => [id, name]));
    return {
      pieces: held.map(({ locationId, onHand, reserved }) => ({
        ...{ onHand, reserved },
        locationName: nameOf.get(locationId) ?? locationId,
      })),
      replenishedAt: rules.map(({ location }) => location.name),
      discrepanciesAt: gaps.map(({ location }) => location.name),
      preorderedAt: quotas.map(({ location }) => location.name),
    };
  }
}
