import { Injectable } from "@nestjs/common";

import {
  isUniqueViolation,
  violatedConstraint,
} from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { listingRowsOf } from "../../listing/domain/listing-rows.js";
import { ListingProjection } from "../../listing/domain/ports/listing-projection.js";
import type { Product } from "../domain/entities/product.js";
import type { ProductSnapshot } from "../domain/entities/product-snapshot.js";
import { ProductWrittenElsewhereError } from "../domain/errors/product-errors.js";
import { ProductSlugTakenError } from "../domain/errors/publication-errors.js";
import { GtinTakenError } from "../domain/errors/detail-errors.js";
import { CombinationTakenError } from "../domain/errors/variant-errors.js";
import { ProductRepository } from "../domain/ports/product.repository.js";
import { mediaColumns } from "./presentation.mapper.js";
import {
  formatColumns,
  productColumns,
  toDomain,
  variantColumns,
  WITH_PARTS,
} from "./product.mapper.js";

/** La clé qui tient une combinaison par déclinaison non supprimée. */
const COMBINATION_COLUMN = "combination_key";
/** La clé qui tient un code-barres par déclinaison non supprimée, dans tout le catalogue. */
const GTIN_COLUMN = "gtin_key";

/** Ce qu'un geste peut changer sur une déclinaison existante ; le reste est fixé à sa création. */
const MUTABLE_VARIANT_COLUMNS = {
  priceCents: true,
  status: true,
  parcelLengthMm: true,
  parcelWidthMm: true,
  parcelHeightMm: true,
  parcelWeightGrams: true,
  gtin: true,
  supplierName: true,
  supplierReference: true,
} as const;
const MUTABLE_KEYS = Object.keys(
  MUTABLE_VARIANT_COLUMNS,
) as readonly (keyof typeof MUTABLE_VARIANT_COLUMNS)[];

/**
 * Adaptateur Prisma du port d'écriture du produit.
 *
 * `load` verrouille la ligne du produit (`FOR UPDATE`) : appelé dans l'unité
 * de travail du geste, il fait attendre tout autre geste sur ce produit
 * jusqu'au `COMMIT`. `save` écrit le produit entier, sans jamais détruire une
 * ligne : la déclinaison par défaut après les déclinaisons (clés croisées),
 * seules les déclinaisons neuves ou changées partent en base, l'historique
 * des prix reçoit les lignes du geste, et les adresses que le produit ne
 * tenait pas encore s'AJOUTENT à `product_slug` (aucune n'est retirée).
 *
 * **La vitrine filtrée se récrit ici** (`plan-catalogue.md`, § 6.3) : c'est
 * le seul chemin par lequel un produit s'écrit, brouillon, geste sous la règle
 * de publication ou médiathèque compris. Publier, dépublier, changer un prix,
 * arrêter une déclinaison, poser une coupe ou une composition, déplacer,
 * archiver, supprimer : la projection suit dans la même transaction, sans
 * qu'aucun geste ait à y penser.
 */
@Injectable()
export class PrismaProductRepository extends ProductRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly listing: ListingProjection,
  ) {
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
      await this.saveSlugs(snapshot);
      await this.saveFormats(snapshot);
      await this.saveColours(snapshot);
      await this.saveVariants(snapshot);
      await this.saveMedia(snapshot);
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
    await this.listing.replace(snapshot.id, listingRowsOf(snapshot));
  }

  private async saveProduct(snapshot: ProductSnapshot): Promise<void> {
    const columns = productColumns(snapshot);
    await this.prisma.folieShopProduct.upsert({
      where: { id: snapshot.id },
      create: { id: snapshot.id, ...columns },
      update: columns,
    });
  }

  /**
   * Sans `skipDuplicates` : une adresse prise entre-temps par un autre
   * produit fait sauter la clé primaire, traduite en le refus du geste.
   */
  private async saveSlugs(snapshot: ProductSnapshot): Promise<void> {
    const wanted = [...(snapshot.slug === null ? [] : [snapshot.slug]), ...snapshot.formerSlugs];
    if (wanted.length === 0) {
      return;
    }
    const held = await this.prisma.folieShopProductSlug.findMany({
      where: { productId: snapshot.id },
      select: { slug: true },
    });
    const known = new Set(held.map((row) => row.slug));
    const fresh = wanted.filter((slug) => !known.has(slug));
    if (fresh.length === 0) {
      return;
    }
    try {
      await this.prisma.folieShopProductSlug.createMany({
        data: fresh.map((slug) => ({ slug, productId: snapshot.id })),
      });
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        throw new ProductSlugTakenError(snapshot.slug ?? fresh.join(", "), null);
      }
      throw error;
    }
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

  /**
   * Les places des galeries, réécrites seulement si elles ont changé.
   *
   * Effacer puis recréer ces lignes ne détruit rien du métier : ce sont des
   * rattachements à des images de la médiathèque (le pendant de
   * `pim.product_media`), dont l'agrégat garde l'ordre et l'unicité. Le
   * produit est verrouillé par `load` : aucune autre saisie ne les écrit entre
   * la lecture et l'écriture.
   */
  private async saveMedia(snapshot: ProductSnapshot): Promise<void> {
    const wanted = mediaColumns(snapshot.id, snapshot.galleries);
    const stored = await this.prisma.folieShopProductMedia.findMany({
      where: { productId: snapshot.id },
      select: { colourId: true, url: true, position: true },
    });
    const key = (row: { colourId: string | null; url: string; position: number }) =>
      `${row.colourId ?? ""}|${String(row.position)}|${row.url}`;
    const before = new Set(stored.map(key));
    if (before.size === wanted.length && wanted.every((row) => before.has(key(row)))) {
      return;
    }
    await this.prisma.folieShopProductMedia.deleteMany({ where: { productId: snapshot.id } });
    if (wanted.length > 0) {
      await this.prisma.folieShopProductMedia.createMany({ data: wanted });
    }
  }

  /** Crée les neuves en une écriture, met à jour celles dont une colonne a changé. */
  private async saveVariants(snapshot: ProductSnapshot): Promise<void> {
    const stored = await this.prisma.folieShopVariant.findMany({
      where: { productId: snapshot.id },
      select: { id: true, ...MUTABLE_VARIANT_COLUMNS },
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
      const columns = variantColumns(snapshot.id, variant);
      if (row !== undefined && MUTABLE_KEYS.some((key) => row[key] !== columns[key])) {
        await this.prisma.folieShopVariant.update({ where: { id: variant.id }, data: columns });
      }
    }
  }
}

/**
 * Une contrainte unique qui saute : une autre saisie a écrit entre la lecture
 * et l'écriture. La combinaison et le code-barres se disent comme le refus du
 * geste ; un SKU ou une racine pris, comme une modification concurrente
 * (l'adresse a son propre refus, dans `saveSlugs`).
 */
function uniqueRefusal(
  error: unknown,
  productName: string,
): CombinationTakenError | GtinTakenError | ProductWrittenElsewhereError {
  const constraint = violatedConstraint(error) ?? "";
  if (constraint.includes(COMBINATION_COLUMN)) {
    return new CombinationTakenError(null);
  }
  if (constraint.includes(GTIN_COLUMN)) {
    return new GtinTakenError(null, null);
  }
  return new ProductWrittenElsewhereError(productName);
}
