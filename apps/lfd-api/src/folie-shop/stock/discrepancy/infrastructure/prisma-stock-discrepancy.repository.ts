import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { StockDiscrepancy } from "../domain/entities/stock-discrepancy.js";
import { StockDiscrepancyRepository } from "../domain/ports/stock-discrepancy.repository.js";

/** Adaptateur Prisma : les origines s'ajoutent, l'écart se ferme une fois. */
@Injectable()
export class PrismaStockDiscrepancyRepository extends StockDiscrepancyRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async openAt(locationId: string, skus?: readonly string[]): Promise<readonly StockDiscrepancy[]> {
    const rows = await this.prisma.folieShopStockDiscrepancy.findMany({
      where: {
        locationId,
        closedAt: null,
        ...(skus === undefined ? {} : { itemRef: { in: [...skus] } }),
      },
      include: { origins: { orderBy: { at: "asc" } } },
      orderBy: { itemRef: "asc" },
    });
    return rows.map(({ itemRef, origins, ...row }) =>
      StockDiscrepancy.rehydrate({
        ...row,
        sku: itemRef,
        origins: origins.map(({ shopSalesId, pieces, at }) => ({ shopSalesId, pieces, at })),
      }),
    );
  }

  async save(discrepancy: StockDiscrepancy): Promise<void> {
    const { id, locationId, sku, openedAt, closedAt, closedByCountId } =
      discrepancy.toPersistence();
    await this.prisma.folieShopStockDiscrepancy.upsert({
      where: { id },
      create: { id, locationId, itemRef: sku, openedAt },
      update: { closedAt, closedByCountId },
    });
    if (discrepancy.newOrigins.length > 0) {
      await this.prisma.folieShopStockDiscrepancyOrigin.createMany({
        data: discrepancy.newOrigins.map((origin) => ({ ...origin, discrepancyId: id })),
      });
    }
  }
}
