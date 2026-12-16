import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import {
  ProductVariantsReader,
  type ProductVariants,
} from "../../channels/product-variants.reader.js";
import { FOLIE_SHOP_LANGUAGES } from "../../shared/domain/localized-text.js";

const VARIANTS_SELECT = {
  id: true,
  name: true,
  categoryId: true,
  status: true,
  variants: {
    where: { status: { not: "deleted" } },
    select: { sku: true, status: true, size: { select: { code: true, position: true } } },
  },
} as const;

@Injectable()
export class PrismaProductVariantsReader extends ProductVariantsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async variantsOf(productIds: readonly string[]): Promise<ReadonlyMap<string, ProductVariants>> {
    if (productIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.folieShopProduct.findMany({
      where: { id: { in: [...productIds] }, status: { not: "deleted" } },
      select: VARIANTS_SELECT,
    });
    return new Map(
      rows.map(({ id, name, categoryId, status, variants }) => [
        id,
        {
          productId: id,
          productName: readLocalizedColumn(FOLIE_SHOP_LANGUAGES, name, "folie_shop.product.name"),
          categoryId,
          archived: status === "archived",
          variants: [...variants]
            .sort(
              (a, b) =>
                (a.size?.position ?? 0) - (b.size?.position ?? 0) || (a.sku < b.sku ? -1 : 1),
            )
            .map((variant) => ({
              sku: variant.sku,
              sizeCode: variant.size?.code ?? null,
              active: variant.status === "active",
            })),
        },
      ]),
    );
  }
}
