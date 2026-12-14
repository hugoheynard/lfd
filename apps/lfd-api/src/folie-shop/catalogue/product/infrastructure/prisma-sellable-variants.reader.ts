import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  SellableVariantsReader,
  type Sellability,
} from "../../channels/sellable-variants.reader.js";

/** Le lot entier en une requête, le statut du produit joint ; les supprimées n'en sortent pas. */
@Injectable()
export class PrismaSellableVariantsReader extends SellableVariantsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async sellabilityOf(skus: readonly string[]): Promise<ReadonlyMap<string, Sellability>> {
    if (skus.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.folieShopVariant.findMany({
      where: { sku: { in: [...skus] }, status: { not: "deleted" } },
      select: { sku: true, status: true, priceCents: true, product: { select: { status: true } } },
    });
    return new Map(
      rows.map((row) => {
        const active = row.status === "active";
        const productPublished = row.product.status === "published";
        const sellable = active && productPublished && row.priceCents !== null;
        return [row.sku, { active, productPublished, sellable }];
      }),
    );
  }
}
