import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  CategoryContentsReader,
  type CategoryContents,
} from "../domain/ports/category-contents.js";

/** Compte, en base, ce qu'une catégorie contient encore de vivant. */
@Injectable()
export class PrismaCategoryContentsReader extends CategoryContentsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async contentsOf(categoryId: string): Promise<CategoryContents> {
    const activeSubcategories = await this.prisma.folieShopCategory.count({
      where: { parentId: categoryId, status: "active" },
    });
    return { activeSubcategories };
  }
}
