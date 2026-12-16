import { Injectable } from "@nestjs/common";

import { violatedConstraint } from "../../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../../platform/database/prisma.service.js";
import { sameSeasonProduct, type SeasonProduct } from "../domain/entities/season-product.js";
import { Season } from "../domain/entities/season.js";
import { SeasonCodeTakenError } from "../domain/errors/season-errors.js";
import { SeasonRepository } from "../domain/ports/season.repository.js";
import { toProduct, toRow, toSnapshot } from "./season.mapper.js";

/**
 * Adaptateur Prisma du port d'écriture de la saison. `load` verrouille la ligne
 * (`FOR UPDATE`) jusqu'au `COMMIT` du geste ; l'assortiment se réconcilie avec
 * l'agrégat, et seules les lignes qui changent s'écrivent.
 */
@Injectable()
export class PrismaSeasonRepository extends SeasonRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string): Promise<Season | null> {
    await this.prisma
      .$queryRaw`SELECT "id" FROM "folie_shop"."season" WHERE "id" = ${id} FOR UPDATE`;
    const row = await this.prisma.folieShopSeason.findUnique({
      where: { id },
      include: { products: true },
    });
    return row === null ? null : Season.rehydrate(toSnapshot(row));
  }

  async save(season: Season): Promise<void> {
    const { products, ...head } = season.toPersistence();
    const { id, ...columns } = toRow(head);
    try {
      await this.prisma.folieShopSeason.upsert({
        where: { id },
        create: { id, ...columns },
        update: columns,
      });
    } catch (error: unknown) {
      throw violatedConstraint(error)?.includes("code") === true
        ? new SeasonCodeTakenError(season.code)
        : error;
    }
    await this.reconcile(id, products);
  }

  private async reconcile(seasonId: string, products: readonly SeasonProduct[]): Promise<void> {
    const kept = products.map(({ productId }) => productId);
    await this.prisma.folieShopSeasonProduct.deleteMany({
      where: { seasonId, productId: { notIn: kept } },
    });
    const rows = await this.prisma.folieShopSeasonProduct.findMany({ where: { seasonId } });
    const stored = new Map(rows.map((row) => [row.productId, toProduct(row)]));
    for (const { productId, referenceProductIds, ...columns } of products.filter((product) => {
      const before = stored.get(product.productId);
      return before === undefined || !sameSeasonProduct(before, product);
    })) {
      const data = { ...columns, referenceProductIds: [...referenceProductIds] };
      await this.prisma.folieShopSeasonProduct.upsert({
        where: { seasonId_productId: { seasonId, productId } },
        create: { seasonId, productId, ...data },
        update: data,
      });
    }
  }
}
