import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import {
  VariantClassificationReader,
  type VariantClassification,
} from "../../channels/variant-classification.reader.js";
import { FOLIE_SHOP_LANGUAGES, type LocalizedText } from "../../shared/domain/localized-text.js";

const CLASSIFICATION_SELECT = {
  sku: true,
  productId: true,
  sizeId: true,
  colourId: true,
  status: true,
  supplierName: true,
  supplierReference: true,
  product: { select: { name: true, categoryId: true } },
  size: { select: { code: true } },
  colour: { select: { name: true } },
} as const;

/** Le lot entier en une lecture, produit, taille et couleur joints ; les supprimées n'en sortent pas. */
@Injectable()
export class PrismaVariantClassificationReader extends VariantClassificationReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async classificationsOf(
    skus: readonly string[],
  ): Promise<ReadonlyMap<string, VariantClassification>> {
    if (skus.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.folieShopVariant.findMany({
      where: { sku: { in: [...skus] }, status: { not: "deleted" } },
      select: CLASSIFICATION_SELECT,
    });
    return new Map(
      rows.map((row) => {
        const classification: VariantClassification = {
          sku: row.sku,
          productId: row.productId,
          productName: localized(row.product.name, "folie_shop.product.name"),
          categoryId: row.product.categoryId,
          sizeId: row.sizeId,
          sizeCode: row.size?.code ?? null,
          colourId: row.colourId,
          colourName:
            row.colour === null ? null : localized(row.colour.name, "folie_shop.colour.name"),
          supplierName: row.supplierName,
          supplierReference: row.supplierReference,
          active: row.status === "active",
        };
        return [row.sku, classification];
      }),
    );
  }
}

function localized(column: unknown, field: string): LocalizedText {
  return readLocalizedColumn(FOLIE_SHOP_LANGUAGES, column, field);
}
