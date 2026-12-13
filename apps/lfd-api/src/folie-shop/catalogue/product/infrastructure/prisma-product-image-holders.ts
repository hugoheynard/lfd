import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { FOLIE_SHOP_LANGUAGES } from "../../shared/domain/localized-text.js";
import {
  ProductImageHolders,
  type ProductImageHolder,
} from "../domain/ports/product-image-holders.js";

/** Un produit supprimé ne porte plus rien. */
const LIVE_PRODUCT = { status: { not: "deleted" } } as const;

/**
 * Adaptateur Prisma : une requête par question, sur l'index `url` de
 * `product_media`. Un produit qui montre l'image dans deux galeries compte
 * une fois (`DISTINCT` sur le produit).
 */
@Injectable()
export class PrismaProductImageHolders extends ProductImageHolders {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async usesOf(urls: readonly string[]): Promise<ReadonlyMap<string, number>> {
    if (urls.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.folieShopProductMedia.findMany({
      where: { url: { in: [...urls] }, product: LIVE_PRODUCT },
      select: { url: true, productId: true },
      distinct: ["url", "productId"],
    });
    const counts = new Map<string, number>();
    for (const row of rows) {
      counts.set(row.url, (counts.get(row.url) ?? 0) + 1);
    }
    return counts;
  }

  async holdersOf(url: string): Promise<readonly ProductImageHolder[]> {
    const rows = await this.prisma.folieShopProduct.findMany({
      where: { ...LIVE_PRODUCT, media: { some: { url } } },
      select: { id: true, name: true },
    });
    return rows
      .map((row) => {
        const name = readLocalizedColumn(FOLIE_SHOP_LANGUAGES, row.name, "folie_shop.product.name");
        return { productId: row.id, label: name.fr.trim().length === 0 ? row.id : name.fr };
      })
      .sort(
        (a, b) => a.label.localeCompare(b.label, "fr") || a.productId.localeCompare(b.productId),
      );
  }
}
