import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { FOLIE_SHOP_LANGUAGES } from "../../shared/domain/localized-text.js";
import {
  CollectionProducts,
  type CollectionProductFacts,
} from "../domain/ports/collection-products.js";

/** L'état d'un produit, une ligne, supprimés compris : c'est la collection qui les refuse. */
@Injectable()
export class PrismaCollectionProducts extends CollectionProducts {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async factsOf(id: string): Promise<CollectionProductFacts | null> {
    const row = await this.prisma.folieShopProduct.findUnique({
      where: { id },
      select: { id: true, name: true, status: true },
    });
    return row === null
      ? null
      : {
          id: row.id,
          name: readLocalizedColumn(FOLIE_SHOP_LANGUAGES, row.name, "folie_shop.product.name").fr,
          status: row.status,
        };
  }
}
