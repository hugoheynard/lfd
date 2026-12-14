import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { ListingRebuildSources } from "../domain/ports/listing-rebuild-sources.js";

/** Les produits en ligne et ceux que la vitrine porte encore, en une requête. */
@Injectable()
export class PrismaListingRebuildSources extends ListingRebuildSources {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async productIdsToReflect(): Promise<readonly string[]> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "folie_shop"."product" WHERE "status" = 'published'
      UNION
      SELECT "product_id" FROM "folie_shop"."listing_variant"
      ORDER BY 1`;
    return rows.map((row) => row.id);
  }
}
