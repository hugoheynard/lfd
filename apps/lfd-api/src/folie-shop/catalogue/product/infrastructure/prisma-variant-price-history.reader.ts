import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  VariantPriceHistoryReader,
  type PriceChangeView,
} from "../domain/ports/variant-price-history.reader.js";

/** L'historique des prix d'une déclinaison, du plus récent au plus ancien. */
@Injectable()
export class PrismaVariantPriceHistoryReader extends VariantPriceHistoryReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async historyOf(
    productId: string,
    variantId: string,
  ): Promise<readonly PriceChangeView[] | null> {
    const variant = await this.prisma.folieShopVariant.findFirst({
      where: {
        id: variantId,
        productId,
        status: { not: "deleted" },
        product: { status: { not: "deleted" } },
      },
      select: {
        priceChanges: {
          orderBy: [{ at: "desc" }, { id: "desc" }],
          select: { at: true, fromCents: true, toCents: true },
        },
      },
    });
    if (variant === null) {
      return null;
    }
    return variant.priceChanges.map((change) => ({
      at: change.at.toISOString(),
      fromCents: change.fromCents,
      toCents: change.toCents,
    }));
  }
}
