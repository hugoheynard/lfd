import { Injectable } from "@nestjs/common";

import { PimPrismaService } from "../../../database/pim-prisma.service.js";
import { ProductImageRepointing } from "../domain/ports/product-image-repointing.js";

/**
 * L'adaptateur : la fusion par `(fiche, rôle)`, puis le repointage. Sous deux
 * rôles différents, les deux lignes restent : ce ne sont pas des doublons.
 *
 * Les photos des déclinaisons suivent sans fusion : leur clé est l'usage, pas
 * l'adresse, donc un repointage ne crée jamais de doublon.
 */
@Injectable()
export class PrismaProductImageRepointing extends ProductImageRepointing {
  constructor(private readonly prisma: PimPrismaService) {
    super();
  }

  async repoint(from: string, to: string): Promise<number> {
    const rows = await this.prisma.productMedia.findMany({
      where: { mediaUrl: from },
      select: { productId: true, role: true },
    });
    const ofVariants = await this.prisma.variantMedia.findMany({
      where: { mediaUrl: from },
      select: { variant: { select: { productId: true } } },
    });
    if (ofVariants.length > 0) {
      await this.prisma.variantMedia.updateMany({
        where: { mediaUrl: from },
        data: { mediaUrl: to },
      });
    }
    const touched = new Set(ofVariants.map((row) => row.variant.productId));
    if (rows.length === 0) {
      return touched.size;
    }
    await this.prisma.productMedia.deleteMany({
      where: {
        mediaUrl: to,
        OR: rows.map(({ productId, role }) => ({ productId, role })),
      },
    });
    await this.prisma.productMedia.updateMany({
      where: { mediaUrl: from },
      data: { mediaUrl: to },
    });
    rows.forEach((row) => touched.add(row.productId));
    return touched.size;
  }
}
