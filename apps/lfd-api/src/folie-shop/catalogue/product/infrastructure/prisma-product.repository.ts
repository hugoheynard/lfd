import { Injectable } from "@nestjs/common";

import {
  isUniqueViolation,
  violatedConstraint,
} from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { Product } from "../domain/entities/product.js";
import type { ProductSnapshot } from "../domain/entities/product-snapshot.js";
import { ProductWrittenElsewhereError } from "../domain/errors/product-errors.js";
import { CombinationTakenError } from "../domain/errors/variant-errors.js";
import { ProductRepository } from "../domain/ports/product.repository.js";
import {
  formatColumns,
  productColumns,
  toDomain,
  variantColumns,
  WITH_PARTS,
} from "./product.mapper.js";

/** La clé qui tient une combinaison par déclinaison non supprimée. */
const COMBINATION_COLUMN = "combination_key";

/**
 * Adaptateur Prisma du port d'écriture du produit.
 *
 * `load` verrouille la ligne du produit (`FOR UPDATE`) : appelé dans l'unité
 * de travail du geste, il fait attendre tout autre geste sur ce produit
 * jusqu'au `COMMIT`. `save` écrit le produit entier, sans jamais détruire une
 * ligne : la déclinaison par défaut après les déclinaisons (clés croisées),
 * seules les déclinaisons neuves ou changées partent en base, et l'historique
 * des prix reçoit les lignes du geste.
 */
@Injectable()
export class PrismaProductRepository extends ProductRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string): Promise<Product | null> {
    await this.prisma
      .$queryRaw`SELECT "id" FROM "folie_shop"."product" WHERE "id" = ${id} FOR UPDATE`;
    const row = await this.prisma.folieShopProduct.findUnique({
      where: { id },
      include: WITH_PARTS,
    });
    return row === null ? null : toDomain(row);
  }

  async save(product: Product): Promise<void> {
    const snapshot = product.toPersistence();
    try {
      await this.saveProduct(snapshot);
      await this.saveFormats(snapshot);
      await this.saveColours(snapshot);
      await this.saveVariants(snapshot);
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        throw uniqueRefusal(error, product.name.fr);
      }
      throw error;
    }
    await this.prisma.folieShopProduct.update({
      where: { id: snapshot.id },
      data: { defaultVariantId: snapshot.defaultVariantId },
    });
    if (snapshot.priceChanges.length > 0) {
      await this.prisma.folieShopVariantPriceChange.createMany({
        data: snapshot.priceChanges.map((change) => ({ ...change })),
      });
    }
  }

  private async saveProduct(snapshot: ProductSnapshot): Promise<void> {
    const columns = productColumns(snapshot);
    await this.prisma.folieShopProduct.upsert({
      where: { id: snapshot.id },
      create: { id: snapshot.id, ...columns },
      update: columns,
    });
  }

  private async saveFormats(snapshot: ProductSnapshot): Promise<void> {
    for (const { id, ...columns } of formatColumns(snapshot)) {
      await this.prisma.folieShopProductFormat.upsert({
        where: { id },
        create: { id, ...columns },
        update: { label: columns.label, position: columns.position },
      });
    }
  }

  /** Une couleur retirée de l'axe garde sa ligne, sans position. */
  private async saveColours(snapshot: ProductSnapshot): Promise<void> {
    const held = await this.prisma.folieShopProductColour.findMany({
      where: { productId: snapshot.id },
      select: { colourId: true },
    });
    const ids = new Set([...held.map((row) => row.colourId), ...snapshot.colourIds]);
    for (const colourId of ids) {
      const index = snapshot.colourIds.indexOf(colourId);
      const position = index < 0 ? null : index;
      await this.prisma.folieShopProductColour.upsert({
        where: { productId_colourId: { productId: snapshot.id, colourId } },
        create: { productId: snapshot.id, colourId, position },
        update: { position },
      });
    }
  }

  /** Crée les neuves en une écriture, met à jour celles dont une colonne a changé. */
  private async saveVariants(snapshot: ProductSnapshot): Promise<void> {
    const stored = await this.prisma.folieShopVariant.findMany({
      where: { productId: snapshot.id },
      select: { id: true, priceCents: true, status: true },
    });
    const byId = new Map(stored.map((row) => [row.id, row]));
    const fresh = snapshot.variants.filter((variant) => !byId.has(variant.id));
    if (fresh.length > 0) {
      await this.prisma.folieShopVariant.createMany({
        data: fresh.map((variant) => ({ id: variant.id, ...variantColumns(snapshot.id, variant) })),
      });
    }
    for (const variant of snapshot.variants) {
      const row = byId.get(variant.id);
      if (
        row !== undefined &&
        (row.priceCents !== variant.priceCents || row.status !== variant.status)
      ) {
        await this.prisma.folieShopVariant.update({
          where: { id: variant.id },
          data: variantColumns(snapshot.id, variant),
        });
      }
    }
  }
}

/**
 * Une contrainte unique qui saute : une autre saisie a écrit entre la lecture
 * et l'écriture. La combinaison se dit comme le refus du geste ; un SKU ou
 * une racine pris, comme une modification concurrente.
 */
function uniqueRefusal(
  error: unknown,
  productName: string,
): CombinationTakenError | ProductWrittenElsewhereError {
  return violatedConstraint(error)?.includes(COMBINATION_COLUMN) === true
    ? new CombinationTakenError(null)
    : new ProductWrittenElsewhereError(productName);
}
