import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { ActiveVariantsReader, type ActiveVariant } from "../../channels/active-variants.reader.js";
import { FOLIE_SHOP_LANGUAGES } from "../../shared/domain/localized-text.js";

@Injectable()
export class PrismaActiveVariantsReader extends ActiveVariantsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async all(): Promise<readonly ActiveVariant[]> {
    const rows = await this.prisma.folieShopVariant.findMany({
      where: { status: "active", product: { status: { not: "archived" } } },
      select: { sku: true, productId: true, product: { select: { name: true, status: true } } },
      orderBy: { sku: "asc" },
    });
    return rows.map(({ sku, productId, product }) => ({
      ...{ sku, productId },
      productName: readLocalizedColumn(
        FOLIE_SHOP_LANGUAGES,
        product.name,
        "folie_shop.product.name",
      ),
      productPublished: product.status === "published",
    }));
  }
}
