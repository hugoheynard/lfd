import { Injectable } from "@nestjs/common";

import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { FOLIE_SHOP_LANGUAGES } from "../../shared/domain/localized-text.js";
import type { ListedReferenceStatus } from "../../shared/domain/reference-status.js";
import {
  CollectionReader,
  type CollectionProductView,
  type CollectionSummaryView,
  type CollectionView,
} from "../domain/ports/collection.reader.js";
import { LIVE_MEMBER, toSnapshot } from "./collection.mapper.js";

const WITH_PRODUCTS = {
  slugs: { orderBy: { slug: "asc" } },
  products: {
    where: LIVE_MEMBER,
    orderBy: { position: "asc" },
    include: { product: { select: { name: true, status: true } } },
  },
} as const;

/**
 * Adaptateur Prisma du port de lecture des collections ; le statut est dans
 * le `where`, et les produits supprimés sont écartés par la requête.
 */
@Injectable()
export class PrismaCollectionReader extends CollectionReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(status: ListedReferenceStatus): Promise<readonly CollectionSummaryView[]> {
    const rows = await this.prisma.folieShopCollection.findMany({
      where: { status },
      include: { _count: { select: { products: { where: LIVE_MEMBER } } } },
    });
    return rows
      .map((row) => ({
        id: row.id,
        name: readLocalizedColumn(FOLIE_SHOP_LANGUAGES, row.name, "folie_shop.collection.name"),
        slug: row.slug,
        schedule: { startsAt: row.startsAt, endsAt: row.endsAt },
        coverUrl: row.coverUrl,
        status,
        productCount: row._count.products,
      }))
      .sort((a, b) => a.name.fr.localeCompare(b.name.fr, "fr") || a.id.localeCompare(b.id));
  }

  async one(id: string): Promise<CollectionView | null> {
    const row = await this.prisma.folieShopCollection.findFirst({
      where: { id, status: { not: "deleted" } },
      include: WITH_PRODUCTS,
    });
    if (row === null) {
      return null;
    }
    const snapshot = toSnapshot(row);
    const { status } = snapshot;
    if (status === "deleted") {
      throw new CorruptedRecordError("folie_shop.collection.status");
    }
    return {
      id: snapshot.id,
      name: snapshot.name,
      slug: snapshot.slug,
      formerSlugs: snapshot.formerSlugs,
      schedule: { startsAt: snapshot.startsAt, endsAt: snapshot.endsAt },
      coverUrl: snapshot.coverUrl,
      seo: { title: snapshot.seoTitle, description: snapshot.seoDescription },
      status,
      products: row.products.map((member): CollectionProductView => {
        const productStatus = member.product.status;
        if (productStatus === "deleted") {
          throw new CorruptedRecordError("folie_shop.collection_product.status");
        }
        return {
          productId: member.productId,
          name: readLocalizedColumn(
            FOLIE_SHOP_LANGUAGES,
            member.product.name,
            "folie_shop.product.name",
          ),
          status: productStatus,
        };
      }),
    };
  }
}
