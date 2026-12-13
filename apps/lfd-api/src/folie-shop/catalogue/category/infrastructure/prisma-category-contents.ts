import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  CategoryContentsReader,
  type CategoryContents,
} from "../domain/ports/category-contents.js";

/**
 * Compte, en base, ce qu'une catégorie contient encore de vivant : ses
 * sous-catégories en service et ses produits non archivés. Lu sous le verrou
 * de l'arbre, que les gestes qui rangent un produit prennent aussi.
 */
@Injectable()
export class PrismaCategoryContentsReader extends CategoryContentsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async contentsOf(categoryId: string): Promise<CategoryContents> {
    const activeSubcategories = await this.prisma.folieShopCategory.count({
      where: { parentId: categoryId, status: "active" },
    });
    const activeProducts = await this.prisma.folieShopProduct.count({
      where: { categoryId, status: { in: ["draft", "published"] } },
    });
    return { activeSubcategories, activeProducts };
  }
}
