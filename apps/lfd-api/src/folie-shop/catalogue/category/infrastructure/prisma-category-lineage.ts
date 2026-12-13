import { Injectable } from "@nestjs/common";

import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { FOLIE_SHOP_LANGUAGES } from "../../shared/domain/localized-text.js";
import { CategoryLineage, type CategoryParent } from "../domain/ports/category-lineage.js";

/**
 * Remonte l'arbre d'une catégorie à la racine, un parent à la fois. L'arbre
 * du catalogue a quelques niveaux : une requête par niveau coûte moins
 * qu'une requête récursive écrite à la main, que Prisma ne type pas. Une
 * boucle en base — que l'agrégat interdit — est signalée plutôt que suivie.
 */
@Injectable()
export class PrismaCategoryLineage extends CategoryLineage {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async parentOf(id: string): Promise<CategoryParent | null> {
    const row = await this.prisma.folieShopCategory.findUnique({
      where: { id },
      select: { id: true, name: true, status: true, parentId: true },
    });
    if (row === null) {
      return null;
    }
    return {
      id: row.id,
      name: readLocalizedColumn(FOLIE_SHOP_LANGUAGES, row.name, "folie_shop.category.name").fr,
      status: row.status,
      ancestorIds: await this.ancestorsFrom(row.id, row.parentId),
    };
  }

  private async ancestorsFrom(id: string, parentId: string | null): Promise<string[]> {
    const ancestors: string[] = [];
    const seen = new Set([id]);
    let next = parentId;
    while (next !== null) {
      if (seen.has(next)) {
        throw new CorruptedRecordError("folie_shop.category.parent_id");
      }
      seen.add(next);
      ancestors.push(next);
      const row = await this.prisma.folieShopCategory.findUnique({
        where: { id: next },
        select: { parentId: true },
      });
      next = row?.parentId ?? null;
    }
    return ancestors;
  }
}
