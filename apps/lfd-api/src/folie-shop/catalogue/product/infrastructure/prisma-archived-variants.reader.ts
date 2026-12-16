import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import {
  ArchivedVariantsReader,
  type NamedVariant,
} from "../../channels/archived-variants.reader.js";
import { FOLIE_SHOP_LANGUAGES } from "../../shared/domain/localized-text.js";

@Injectable()
export class PrismaArchivedVariantsReader extends ArchivedVariantsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async archivedAmong(skus: readonly string[]): Promise<ReadonlyMap<string, NamedVariant>> {
    if (skus.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.folieShopVariant.findMany({
      where: { sku: { in: [...skus] }, product: { status: "archived" } },
      select: { sku: true, productId: true, product: { select: { name: true } } },
    });
    return new Map(
      rows.map(({ sku, productId, product }) => [
        sku,
        {
          ...{ sku, productId },
          productName: readLocalizedColumn(
            FOLIE_SHOP_LANGUAGES,
            product.name,
            "folie_shop.product.name",
          ),
        },
      ]),
    );
  }
}
