import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { Clock } from "../../../../platform/time/clock.js";
import {
  ListingReader,
  type ListingPage,
  type ListingQuery,
  type ListingScope,
} from "../../channels/listing.reader.js";
import { isCollectionOnShow } from "../../collection/domain/services/collection-visibility.js";
import { assertListingPage, assertListingPriceRange } from "../domain/listing-errors.js";
import { facetsOf } from "./listing-facets.js";
import { facetsQuery, pageQuery, type FacetRow } from "./listing-sql.js";
import { readProductCards } from "./product-cards.js";

/**
 * La liste filtrée, lue sur la projection `listing_variant` en QUATRE
 * requêtes, quel que soit le nombre de produits (§ 6.3, § 8.2) : le
 * périmètre est-il montré, les comptes (total compris), les identifiants de
 * la page, leurs vignettes.
 */
@Injectable()
export class PrismaListingReader extends ListingReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {
    super();
  }

  async list(query: ListingQuery): Promise<ListingPage | null> {
    assertListingPage(query.page);
    assertListingPriceRange(query.filters);
    if (!(await this.isShown(query.scope))) {
      return null;
    }
    const facets = await this.prisma.$queryRaw<FacetRow[]>(facetsQuery(query.scope, query.filters));
    const ids = await this.prisma.$queryRaw<{ id: string }[]>(
      pageQuery(query.scope, query.filters, query.page),
    );
    const total = facets.find((row) => row.facet === "total")?.products ?? 0;
    const products = await readProductCards(
      this.prisma,
      ids.map((row) => row.id),
    );
    return { total, products, facets: facetsOf(facets) };
  }

  /** Une catégorie en service ; une collection en service et dans sa fenêtre, au `Clock`. */
  private async isShown(scope: ListingScope): Promise<boolean> {
    if (scope.kind === "category") {
      const category = await this.prisma.folieShopCategory.findUnique({
        where: { id: scope.categoryId },
        select: { status: true },
      });
      return category?.status === "active";
    }
    const collection = await this.prisma.folieShopCollection.findUnique({
      where: { id: scope.collectionId },
      select: { status: true, startsAt: true, endsAt: true },
    });
    return collection !== null && isCollectionOnShow(collection, this.clock.now());
  }
}
