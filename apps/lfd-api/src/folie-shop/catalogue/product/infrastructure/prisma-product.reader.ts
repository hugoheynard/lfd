import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { FOLIE_SHOP_LANGUAGES, type LocalizedText } from "../../shared/domain/localized-text.js";
import {
  ProductReader,
  type ProductListFilter,
  type ProductSummaryView,
  type ProductView,
} from "../domain/ports/product.reader.js";
import { toView, WITH_PARTS } from "./product.mapper.js";

/** Le colis par défaut de la catégorie : le colis effectif d'une déclinaison qui n'a pas le sien. */
const CATEGORY_PARCEL = {
  parcelLengthMm: true,
  parcelWidthMm: true,
  parcelHeightMm: true,
  parcelWeightGrams: true,
} as const;

/**
 * Adaptateur Prisma du port de lecture des produits : le statut et la
 * catégorie sont dans le `where`, et la liste compte les déclinaisons en base
 * (une requête, quel que soit le nombre de produits). Un produit se lit avec
 * le nom et le colis par défaut de sa catégorie, dans la même requête.
 */
@Injectable()
export class PrismaProductReader extends ProductReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(filter: ProductListFilter): Promise<readonly ProductSummaryView[]> {
    const rows = await this.prisma.folieShopProduct.findMany({
      where: {
        status: filter.status,
        ...(filter.categoryId === null ? {} : { categoryId: filter.categoryId }),
      },
      select: {
        id: true,
        code: true,
        name: true,
        categoryId: true,
        category: { select: { name: true } },
        status: true,
        _count: { select: { variants: { where: { status: { not: "deleted" } } } } },
      },
    });
    const views = rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: readLocalizedColumn(FOLIE_SHOP_LANGUAGES, row.name, "folie_shop.product.name"),
      categoryId: row.categoryId,
      categoryName: categoryNameOf(row.category.name),
      status: filter.status,
      variantCount: row._count.variants,
    }));
    return views.sort(
      (a, b) => a.name.fr.localeCompare(b.name.fr, "fr") || a.id.localeCompare(b.id),
    );
  }

  async one(id: string): Promise<ProductView | null> {
    const row = await this.prisma.folieShopProduct.findFirst({
      where: { id, status: { not: "deleted" } },
      include: { ...WITH_PARTS, category: { select: { ...CATEGORY_PARCEL, name: true } } },
    });
    if (row === null) {
      return null;
    }
    return { ...toView(row, row.category), categoryName: categoryNameOf(row.category.name) };
  }
}

function categoryNameOf(column: unknown): LocalizedText {
  return readLocalizedColumn(FOLIE_SHOP_LANGUAGES, column, "folie_shop.category.name");
}
