import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { CategoryNamesReader } from "../../channels/category-names.reader.js";
import { FOLIE_SHOP_LANGUAGES, type LocalizedText } from "../../shared/domain/localized-text.js";

@Injectable()
export class PrismaCategoryNamesReader extends CategoryNamesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async namesOf(categoryIds: readonly string[]): Promise<ReadonlyMap<string, LocalizedText>> {
    if (categoryIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.folieShopCategory.findMany({
      where: { id: { in: [...categoryIds] }, status: { not: "deleted" } },
      select: { id: true, name: true },
    });
    return new Map(
      rows.map(({ id, name }) => [
        id,
        readLocalizedColumn(FOLIE_SHOP_LANGUAGES, name, "folie_shop.category.name"),
      ]),
    );
  }
}
