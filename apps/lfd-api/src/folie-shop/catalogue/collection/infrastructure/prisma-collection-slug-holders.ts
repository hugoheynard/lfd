import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { FOLIE_SHOP_LANGUAGES } from "../../shared/domain/localized-text.js";
import { CollectionSlugHolders } from "../domain/ports/collection-slug-holders.js";
import type { CollectionSlugHolder } from "../domain/services/collection-slug.js";

/** Qui tient — ou a tenu — une adresse : supprimées comprises, puisqu'une adresse n'est jamais reprise. */
@Injectable()
export class PrismaCollectionSlugHolders extends CollectionSlugHolders {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async holderOf(slug: string): Promise<CollectionSlugHolder | null> {
    const row = await this.prisma.folieShopCollectionSlug.findUnique({
      where: { slug },
      select: { collection: { select: { id: true, name: true, slug: true, status: true } } },
    });
    if (row === null) {
      return null;
    }
    const { collection } = row;
    return {
      collectionId: collection.id,
      name: readLocalizedColumn(FOLIE_SHOP_LANGUAGES, collection.name, "folie_shop.collection.name")
        .fr,
      status: collection.status,
      current: collection.slug === slug,
    };
  }
}
