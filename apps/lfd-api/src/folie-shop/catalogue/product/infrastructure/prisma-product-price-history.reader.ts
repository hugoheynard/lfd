import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { ProductPriceHistoryReader } from "../domain/ports/product-price-history.reader.js";
import type { PriceChange } from "../domain/services/lowest-price.js";

/**
 * Tout l'historique des déclinaisons d'un produit, en une requête : la règle
 * du prix le plus bas a besoin du prix en vigueur au début de la fenêtre, qui
 * peut dater de bien avant.
 */
@Injectable()
export class PrismaProductPriceHistoryReader extends ProductPriceHistoryReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  ofProduct(productId: string): Promise<readonly PriceChange[]> {
    return this.prisma.folieShopVariantPriceChange.findMany({
      where: { variant: { productId } },
      select: { variantId: true, at: true, fromCents: true, toCents: true },
    });
  }
}
