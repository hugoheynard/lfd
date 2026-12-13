import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { FOLIE_SHOP_LANGUAGES } from "../../shared/domain/localized-text.js";
import { GtinHolders, type GtinHolder } from "../domain/ports/gtin-holders.js";
import type { Gtin } from "../domain/value-objects/gtin.js";

/**
 * Qui porte un code-barres : la clé unique `gtin_key` ne vaut que pour une
 * déclinaison non supprimée, la lecture par elle suffit.
 */
@Injectable()
export class PrismaGtinHolders extends GtinHolders {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async holderOf(gtin: Gtin): Promise<GtinHolder | null> {
    const row = await this.prisma.folieShopVariant.findUnique({
      where: { gtinKey: gtin.key },
      select: { id: true, sku: true, product: { select: { name: true } } },
    });
    if (row === null) {
      return null;
    }
    return {
      variantId: row.id,
      sku: row.sku,
      productName: readLocalizedColumn(
        FOLIE_SHOP_LANGUAGES,
        row.product.name,
        "folie_shop.product.name",
      ).fr,
    };
  }
}
