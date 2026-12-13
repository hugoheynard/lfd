import { Injectable } from "@nestjs/common";

import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { FOLIE_SHOP_LANGUAGES } from "../../shared/domain/localized-text.js";
import { CategorySlugHolders } from "../domain/ports/category-slug-holders.js";
import type { CategorySlugHolder } from "../domain/services/category-slug.js";

/** Qui tient — ou a tenu — une adresse : supprimées comprises, puisqu'une adresse n'est jamais reprise. */
@Injectable()
export class PrismaCategorySlugHolders extends CategorySlugHolders {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async holderOf(slug: string): Promise<CategorySlugHolder | null> {
    const row = await this.prisma.folieShopCategorySlug.findUnique({
      where: { slug },
      select: { category: { select: { id: true, name: true, slug: true, status: true } } },
    });
    if (row === null) {
      return null;
    }
    const { category } = row;
    return {
      categoryId: category.id,
      name: readLocalizedColumn(FOLIE_SHOP_LANGUAGES, category.name, "folie_shop.category.name").fr,
      status: category.status,
      current: category.slug === slug,
    };
  }
}
