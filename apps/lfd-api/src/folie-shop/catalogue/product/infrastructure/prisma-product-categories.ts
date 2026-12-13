import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { FOLIE_SHOP_LANGUAGES } from "../../shared/domain/localized-text.js";
import {
  ProductCategories,
  type ProductCategoryFacts,
} from "../domain/ports/product-categories.js";

/** L'état d'une catégorie, lu pour ranger un produit ; supprimées comprises. */
@Injectable()
export class PrismaProductCategories extends ProductCategories {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async placementOf(id: string): Promise<ProductCategoryFacts | null> {
    const row = await this.prisma.folieShopCategory.findUnique({
      where: { id },
      select: { id: true, name: true, status: true },
    });
    if (row === null) {
      return null;
    }
    return {
      id: row.id,
      name: readLocalizedColumn(FOLIE_SHOP_LANGUAGES, row.name, "folie_shop.category.name").fr,
      status: row.status,
    };
  }
}
