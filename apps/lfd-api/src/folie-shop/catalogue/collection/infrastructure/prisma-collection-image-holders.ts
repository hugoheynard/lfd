import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { FOLIE_SHOP_LANGUAGES } from "../../shared/domain/localized-text.js";
import {
  CollectionImageHolders,
  type CollectionImageHolder,
} from "../domain/ports/collection-image-holders.js";

/** Une collection supprimée ne porte plus rien. */
const LIVE_COLLECTION = { status: { not: "deleted" } } as const;

/** Adaptateur Prisma : une requête par question, sur l'index `cover_url` de `collection`. */
@Injectable()
export class PrismaCollectionImageHolders extends CollectionImageHolders {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async usesOf(urls: readonly string[]): Promise<ReadonlyMap<string, number>> {
    if (urls.length === 0) {
      return new Map();
    }
    const groups = await this.prisma.folieShopCollection.groupBy({
      by: ["coverUrl"],
      where: { ...LIVE_COLLECTION, coverUrl: { in: [...urls] } },
      _count: { _all: true },
    });
    const counts = new Map<string, number>();
    for (const group of groups) {
      if (group.coverUrl !== null) {
        counts.set(group.coverUrl, group._count._all);
      }
    }
    return counts;
  }

  async holdersOf(url: string): Promise<readonly CollectionImageHolder[]> {
    const rows = await this.prisma.folieShopCollection.findMany({
      where: { ...LIVE_COLLECTION, coverUrl: url },
      select: { id: true, name: true },
    });
    return rows
      .map((row) => {
        const name = readLocalizedColumn(
          FOLIE_SHOP_LANGUAGES,
          row.name,
          "folie_shop.collection.name",
        );
        return { collectionId: row.id, label: name.fr.trim().length === 0 ? row.id : name.fr };
      })
      .sort(
        (a, b) =>
          a.label.localeCompare(b.label, "fr") || a.collectionId.localeCompare(b.collectionId),
      );
  }
}
