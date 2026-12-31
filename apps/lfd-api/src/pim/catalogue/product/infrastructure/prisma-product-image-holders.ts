import { Injectable } from "@nestjs/common";

import { PimPrismaService } from "../../../database/pim-prisma.service.js";
import { optionalLocalizedColumn } from "../../../shared/json-readers.js";
import { sourceLabel } from "../../shared/domain/value-objects/localized-text.js";
import {
  ProductImageHolders,
  type ProductImageHolder,
} from "../domain/ports/product-image-holders.js";

/**
 * L'adaptateur, sur les photos de la fiche ET celles de ses déclinaisons,
 * archivées comprises : une déclinaison se désarchive, et sa photo avec.
 *
 * Une fiche supprimée n'affiche plus rien : la compter garderait une image
 * « utilisée » par une fiche qu'aucun écran ne retrouve.
 *
 * Un porteur peut tenir la même image sous deux RÔLES : la question est « qui
 * l'affiche », pas « à combien de places », d'où le dédoublonnage par
 * identifiant.
 */
@Injectable()
export class PrismaProductImageHolders extends ProductImageHolders {
  constructor(private readonly prisma: PimPrismaService) {
    super();
  }

  async usesOf(urls: readonly string[]): Promise<ReadonlyMap<string, number>> {
    const wanted = [...new Set(urls)];
    if (wanted.length === 0) {
      return new Map();
    }
    const [byProduct, byVariant] = await Promise.all([
      this.prisma.productMedia.groupBy({
        by: ["mediaUrl"],
        where: { mediaUrl: { in: wanted }, product: { status: { not: "deleted" } } },
        _count: { _all: true },
      }),
      this.prisma.variantMedia.groupBy({
        by: ["mediaUrl"],
        where: { mediaUrl: { in: wanted }, variant: { product: { status: { not: "deleted" } } } },
        _count: { _all: true },
      }),
    ]);
    const uses = new Map<string, number>();
    for (const group of [...byProduct, ...byVariant]) {
      uses.set(group.mediaUrl, (uses.get(group.mediaUrl) ?? 0) + group._count._all);
    }
    return uses;
  }

  async holdersOf(url: string): Promise<readonly ProductImageHolder[]> {
    const [ofProducts, ofVariants] = await Promise.all([
      this.prisma.productMedia.findMany({
        where: { mediaUrl: url, product: { status: { not: "deleted" } } },
        select: { product: { select: { id: true, name: true } } },
      }),
      this.prisma.variantMedia.findMany({
        where: { mediaUrl: url, variant: { product: { status: { not: "deleted" } } } },
        select: { variant: { select: { product: { select: { id: true, name: true } } } } },
      }),
    ]);
    const holders = new Map<string, ProductImageHolder>();
    for (const { id, name } of [
      ...ofProducts.map((row) => row.product),
      ...ofVariants.map((row) => row.variant.product),
    ]) {
      holders.set(id, { id, label: sourceLabel(optionalLocalizedColumn(name), id) });
    }
    return [...holders.values()];
  }
}
