import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { ReferencePriceReader } from "../../channels/reference-price.reader.js";
import { lowestPriceOver, type PriceChange } from "../domain/services/lowest-price.js";

/**
 * L'historique du lot jusqu'à l'instant demandé, en une requête, puis la
 * règle du domaine (`lowestPriceOver`) déclinaison par déclinaison. Tout
 * l'historique antérieur est lu : la règle a besoin du prix en vigueur au
 * début de la fenêtre, qui peut dater de bien avant.
 */
@Injectable()
export class PrismaReferencePriceReader extends ReferencePriceReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async lowestBefore(
    skus: readonly string[],
    at: Date,
  ): Promise<ReadonlyMap<string, number | null>> {
    if (skus.length === 0) {
      return new Map();
    }
    const variants = await this.prisma.folieShopVariant.findMany({
      where: { sku: { in: [...skus] } },
      select: {
        id: true,
        sku: true,
        priceChanges: {
          where: { at: { lte: at } },
          select: { at: true, fromCents: true, toCents: true },
        },
      },
    });
    return new Map(
      variants.map((variant) => {
        const history: PriceChange[] = variant.priceChanges.map((change) => ({
          variantId: variant.id,
          ...change,
        }));
        return [variant.sku, lowestPriceOver(history, at)];
      }),
    );
  }
}
