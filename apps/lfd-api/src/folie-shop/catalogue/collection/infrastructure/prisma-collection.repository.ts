import { Injectable } from "@nestjs/common";

import { isUniqueViolation } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { Collection } from "../domain/entities/collection.js";
import type { CollectionSnapshot } from "../domain/entities/collection-snapshot.js";
import { CollectionSlugTakenError } from "../domain/errors/collection-errors.js";
import { CollectionRepository } from "../domain/ports/collection.repository.js";
import { collectionColumns, toDomain, WITH_PARTS } from "./collection.mapper.js";

/**
 * Adaptateur Prisma du port d'écriture de la collection.
 *
 * `load` verrouille la ligne (`FOR UPDATE`) : appelé dans l'unité de travail
 * du geste, il fait attendre tout autre geste sur cette collection jusqu'au
 * `COMMIT`. `save` écrit la ligne entière, réécrit l'ordre de ses produits
 * s'il a changé (la ligne d'un produit supprimé part alors : elle ne comptait
 * plus), puis AJOUTE les adresses qu'elle ne tenait pas encore ; aucune n'est
 * jamais retirée.
 */
@Injectable()
export class PrismaCollectionRepository extends CollectionRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string): Promise<Collection | null> {
    await this.prisma
      .$queryRaw`SELECT "id" FROM "folie_shop"."collection" WHERE "id" = ${id} FOR UPDATE`;
    const row = await this.prisma.folieShopCollection.findUnique({
      where: { id },
      include: WITH_PARTS,
    });
    return row === null ? null : toDomain(row);
  }

  async save(collection: Collection): Promise<void> {
    const snapshot = collection.toPersistence();
    const columns = collectionColumns(snapshot);
    await this.prisma.folieShopCollection.upsert({
      where: { id: snapshot.id },
      create: { id: snapshot.id, ...columns },
      update: columns,
    });
    await this.saveProducts(snapshot);
    await this.saveSlugs(snapshot);
  }

  private async saveProducts(snapshot: CollectionSnapshot): Promise<void> {
    const stored = await this.prisma.folieShopCollectionProduct.findMany({
      where: { collectionId: snapshot.id },
      orderBy: { position: "asc" },
      select: { productId: true },
    });
    const unchanged =
      stored.length === snapshot.productIds.length &&
      stored.every((row, index) => row.productId === snapshot.productIds[index]);
    if (unchanged) {
      return;
    }
    await this.prisma.folieShopCollectionProduct.deleteMany({
      where: { collectionId: snapshot.id },
    });
    await this.prisma.folieShopCollectionProduct.createMany({
      data: snapshot.productIds.map((productId, position) => ({
        collectionId: snapshot.id,
        productId,
        position,
      })),
    });
  }

  private async saveSlugs(snapshot: CollectionSnapshot): Promise<void> {
    const held = await this.prisma.folieShopCollectionSlug.findMany({
      where: { collectionId: snapshot.id },
      select: { slug: true },
    });
    const known = new Set(held.map((row) => row.slug));
    const fresh = [snapshot.slug, ...snapshot.formerSlugs].filter((slug) => !known.has(slug));
    if (fresh.length === 0) {
      return;
    }
    try {
      await this.prisma.folieShopCollectionSlug.createMany({
        data: fresh.map((slug) => ({ slug, collectionId: snapshot.id })),
      });
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        throw new CollectionSlugTakenError(snapshot.slug, null);
      }
      throw error;
    }
  }
}
