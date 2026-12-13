import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { ListedReferenceStatus } from "../../shared/domain/reference-status.js";
import { CategoryReader, type CategoryView } from "../domain/ports/category.reader.js";
import { toView, WITH_SLUGS } from "./category.mapper.js";

/** Adaptateur Prisma du port de lecture des catégories ; le statut est dans le `where`. */
@Injectable()
export class PrismaCategoryReader extends CategoryReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(status: ListedReferenceStatus): Promise<readonly CategoryView[]> {
    const rows = await this.prisma.folieShopCategory.findMany({
      where: { status },
      include: WITH_SLUGS,
    });
    return rows.map(toView);
  }

  async one(id: string): Promise<CategoryView | null> {
    const row = await this.prisma.folieShopCategory.findFirst({
      where: { id, status: { not: "deleted" } },
      include: WITH_SLUGS,
    });
    return row === null ? null : toView(row);
  }
}
