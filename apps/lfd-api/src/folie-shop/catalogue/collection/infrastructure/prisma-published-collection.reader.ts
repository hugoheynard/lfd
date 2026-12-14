import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { Clock } from "../../../../platform/time/clock.js";
import {
  PublishedCollectionReader,
  type PublishedCollectionLookup,
} from "../../channels/published-collection.reader.js";
import { readProductCards } from "../../listing/infrastructure/product-cards.js";
import { FOLIE_SHOP_LANGUAGES } from "../../shared/domain/localized-text.js";
import { isCollectionOnShow } from "../domain/services/collection-visibility.js";

/**
 * La collection montrée : l'adresse par clé primaire de `collection_slug`, la
 * collection et l'ordre de ses produits joints, sa visibilité jugée au
 * `Clock` (`isCollectionOnShow`), puis les vignettes de ceux qui sont en
 * vitrine — trois requêtes, quel que soit le nombre de produits.
 */
@Injectable()
export class PrismaPublishedCollectionReader extends PublishedCollectionReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {
    super();
  }

  async bySlug(slug: string): Promise<PublishedCollectionLookup | null> {
    const held = await this.prisma.folieShopCollectionSlug.findUnique({
      where: { slug },
      select: {
        collection: {
          include: { products: { orderBy: { position: "asc" }, select: { productId: true } } },
        },
      },
    });
    const collection = held?.collection;
    if (collection === undefined || !isCollectionOnShow(collection, this.clock.now())) {
      return null;
    }
    if (collection.slug !== slug) {
      return { kind: "redirect", to: collection.slug };
    }
    const localized = (column: unknown, field: string) =>
      readLocalizedColumn(FOLIE_SHOP_LANGUAGES, column, field);
    return {
      kind: "collection",
      collection: {
        id: collection.id,
        slug: collection.slug,
        name: localized(collection.name, "folie_shop.collection.name"),
        coverUrl: collection.coverUrl,
        seo: {
          title:
            collection.seoTitle === null
              ? null
              : localized(collection.seoTitle, "folie_shop.collection.seo_title"),
          description:
            collection.seoDescription === null
              ? null
              : localized(collection.seoDescription, "folie_shop.collection.seo_description"),
        },
        products: await readProductCards(
          this.prisma,
          collection.products.map((row) => row.productId),
        ),
      },
    };
  }
}
