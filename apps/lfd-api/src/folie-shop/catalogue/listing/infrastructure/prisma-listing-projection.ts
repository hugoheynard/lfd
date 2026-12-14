import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { ListingProjection } from "../domain/ports/listing-projection.js";
import type { ListingRow } from "../domain/listing-rows.js";

/**
 * Adaptateur Prisma de la vitrine filtrée : les lignes d'un produit
 * s'effacent puis se récrivent. Ce `DELETE` ne détruit aucune donnée métier
 * — la table est une projection, tout s'y redérive du produit — et il tient
 * dans la transaction ambiante du geste, sous le verrou du produit
 * (`ProductRepository.load`). Un produit hors vitrine ne coûte qu'une
 * instruction.
 */
@Injectable()
export class PrismaListingProjection extends ListingProjection {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async replace(productId: string, rows: readonly ListingRow[]): Promise<void> {
    await this.prisma.folieShopListingVariant.deleteMany({ where: { productId } });
    if (rows.length > 0) {
      await this.prisma.folieShopListingVariant.createMany({
        data: rows.map((row) => ({ ...row })),
      });
    }
  }
}
