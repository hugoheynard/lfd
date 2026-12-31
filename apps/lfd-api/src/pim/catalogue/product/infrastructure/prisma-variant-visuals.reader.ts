import { Injectable } from "@nestjs/common";

import { PimPrismaService } from "../../../database/pim-prisma.service.js";
import { ImageCatalogue } from "../../shared/domain/ports/image-catalogue.js";
import {
  VariantVisualsReader,
  type VariantWithOwnVisuals,
} from "../domain/ports/variant-visuals.reader.js";

/**
 * L'adaptateur, sur `variant_media`. La médiathèque décrit les images par son
 * port ; une image qu'elle ne connaît pas n'est pas rendue, et la déclinaison
 * suit alors la fiche : mieux qu'une image cassée en boutique.
 */
@Injectable()
export class PrismaVariantVisualsReader extends VariantVisualsReader {
  constructor(
    private readonly prisma: PimPrismaService,
    private readonly images: ImageCatalogue,
  ) {
    super();
  }

  async ofProducts(productIds: readonly string[]): Promise<readonly VariantWithOwnVisuals[]> {
    if (productIds.length === 0) {
      return [];
    }
    const rows = await this.prisma.variantMedia.findMany({
      where: { variant: { productId: { in: [...productIds] } } },
      orderBy: [{ variantId: "asc" }, { role: "asc" }],
      select: {
        variantId: true,
        role: true,
        mediaUrl: true,
        variant: { select: { sku: true, productId: true } },
      },
    });
    if (rows.length === 0) {
      return [];
    }
    const images = await this.images.describe(rows.map((row) => row.mediaUrl));
    const byVariant = new Map<string, VariantWithOwnVisuals>();
    for (const row of rows) {
      const image = images.get(row.mediaUrl);
      if (image === undefined) {
        continue;
      }
      const known = byVariant.get(row.variantId);
      byVariant.set(row.variantId, {
        productId: row.variant.productId,
        variantId: row.variantId,
        sku: row.variant.sku,
        visuals: {
          ...(known?.visuals ?? { hero: null, thumbnail: null }),
          [row.role]: { ...image, role: row.role },
        },
      });
    }
    return [...byVariant.values()];
  }
}
