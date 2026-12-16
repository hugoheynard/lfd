import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../../platform/database/prisma.service.js";
import { PurchaseCoverage } from "../domain/entities/purchase-coverage.js";
import {
  PurchaseCoverageReader,
  PurchaseCoverageRepository,
} from "../domain/ports/purchase-coverages.js";

@Injectable()
export class PrismaPurchaseCoverageRepository extends PurchaseCoverageRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(categoryId: string): Promise<PurchaseCoverage | null> {
    const row = await this.prisma.folieShopPurchaseCoverage.findUnique({ where: { categoryId } });
    return row === null ? null : PurchaseCoverage.rehydrate(row);
  }

  async save(coverage: PurchaseCoverage): Promise<void> {
    const { categoryId, weeks, withdrawnAt } = coverage.toPersistence();
    await this.prisma.folieShopPurchaseCoverage.upsert({
      where: { categoryId },
      create: { categoryId, weeks, withdrawnAt },
      update: { weeks, withdrawnAt },
    });
  }
}

@Injectable()
export class PrismaPurchaseCoverageReader extends PurchaseCoverageReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async all(): Promise<ReadonlyMap<string, number>> {
    const rows = await this.prisma.folieShopPurchaseCoverage.findMany({
      where: { withdrawnAt: null },
    });
    return new Map(rows.map(({ categoryId, weeks }) => [categoryId, weeks]));
  }
}
