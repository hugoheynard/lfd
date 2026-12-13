import { Injectable } from "@nestjs/common";

import { isUniqueViolation } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { Category } from "../domain/entities/category.js";
import { CategorySlugTakenError } from "../domain/errors/category-errors.js";
import { CategoryRepository } from "../domain/ports/category.repository.js";
import { categoryColumns, toDomain, WITH_SLUGS } from "./category.mapper.js";

/**
 * Adaptateur Prisma du port d'écriture de la catégorie.
 *
 * `save` écrit la ligne entière, puis AJOUTE les adresses qu'elle ne tenait
 * pas encore ; aucune n'est jamais retirée. L'ajout se fait sans
 * `skipDuplicates` : une adresse prise entre-temps par une autre catégorie
 * fait sauter la clé primaire de `category_slug` (seule contrainte unique de
 * la table), traduite en le même refus que celui du geste. Appelé dans
 * l'unité de travail du geste : la ligne, ses adresses et le fait partent
 * ensemble.
 */
@Injectable()
export class PrismaCategoryRepository extends CategoryRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string): Promise<Category | null> {
    const row = await this.prisma.folieShopCategory.findUnique({
      where: { id },
      include: WITH_SLUGS,
    });
    return row === null ? null : toDomain(row);
  }

  async save(category: Category): Promise<void> {
    const snapshot = category.toPersistence();
    const columns = categoryColumns(snapshot);
    await this.prisma.folieShopCategory.upsert({
      where: { id: snapshot.id },
      create: { id: snapshot.id, ...columns },
      update: columns,
    });
    const held = await this.prisma.folieShopCategorySlug.findMany({
      where: { categoryId: snapshot.id },
      select: { slug: true },
    });
    const known = new Set(held.map((row) => row.slug));
    const fresh = [snapshot.slug, ...snapshot.formerSlugs].filter((slug) => !known.has(slug));
    if (fresh.length === 0) {
      return;
    }
    try {
      await this.prisma.folieShopCategorySlug.createMany({
        data: fresh.map((slug) => ({ slug, categoryId: snapshot.id })),
      });
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        throw new CategorySlugTakenError(snapshot.slug, null);
      }
      throw error;
    }
  }
}
