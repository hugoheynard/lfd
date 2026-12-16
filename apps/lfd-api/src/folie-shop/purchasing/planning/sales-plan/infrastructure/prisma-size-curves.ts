import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../../platform/database/prisma.service.js";
import { SizeCurve, type SizeWeight } from "../domain/entities/size-curve.js";
import { SizeCurveReader, SizeCurveRepository } from "../domain/ports/size-curves.js";

@Injectable()
export class PrismaSizeCurveRepository extends SizeCurveRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  /** Verrouille la courbe : deux saisies se suivent, leurs tailles ne se mélangent pas. */
  async load(categoryId: string): Promise<SizeCurve | null> {
    await this.prisma
      .$queryRaw`SELECT "category_id" FROM "folie_shop"."size_curve" WHERE "category_id" = ${categoryId} FOR UPDATE`;
    const row = await this.prisma.folieShopSizeCurve.findUnique({
      where: { categoryId },
      include: { weights: true },
    });
    return row === null ? null : SizeCurve.rehydrate(row);
  }

  async save(curve: SizeCurve): Promise<void> {
    const { categoryId, weights, withdrawnAt } = curve.toPersistence();
    await this.prisma.folieShopSizeCurve.upsert({
      where: { categoryId },
      create: { categoryId, withdrawnAt },
      update: { withdrawnAt },
    });
    await this.prisma.folieShopSizeCurveWeight.deleteMany({ where: { categoryId } });
    await this.prisma.folieShopSizeCurveWeight.createMany({
      data: weights.map(({ sizeCode, weight }) => ({ categoryId, sizeCode, weight })),
    });
  }
}

@Injectable()
export class PrismaSizeCurveReader extends SizeCurveReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async all(): Promise<ReadonlyMap<string, readonly SizeWeight[]>> {
    const rows = await this.prisma.folieShopSizeCurve.findMany({
      where: { withdrawnAt: null },
      include: { weights: { orderBy: { sizeCode: "asc" } } },
    });
    return new Map(
      rows.map(({ categoryId, weights }) => [
        categoryId,
        weights.map(({ sizeCode, weight }) => ({ sizeCode, weight })),
      ]),
    );
  }
}
