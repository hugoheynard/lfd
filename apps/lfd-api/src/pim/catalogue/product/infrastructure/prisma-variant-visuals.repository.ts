import { Injectable } from "@nestjs/common";

import { PimPrismaService } from "../../../database/pim-prisma.service.js";
import { ImageCatalogue, UnknownImageError } from "../../shared/domain/ports/image-catalogue.js";
import {
  VariantVisualsRepository,
  type VariantVisualUrls,
} from "../domain/ports/variant-visuals.repository.js";
import { VARIANT_MEDIA_ROLES } from "../domain/services/variant-visuals.js";

/** Un usage rendu à la fiche perd sa ligne ; un usage posé la crée ou la réécrit. */
@Injectable()
export class PrismaVariantVisualsRepository extends VariantVisualsRepository {
  constructor(
    private readonly prisma: PimPrismaService,
    private readonly images: ImageCatalogue,
  ) {
    super();
  }

  async replace(variantId: string, visuals: VariantVisualUrls): Promise<void> {
    for (const role of VARIANT_MEDIA_ROLES) {
      const mediaUrl = visuals[role];
      if (mediaUrl === null) {
        await this.prisma.variantMedia.deleteMany({ where: { variantId, role } });
        continue;
      }
      if (!(await this.images.has(mediaUrl))) {
        throw new UnknownImageError(mediaUrl);
      }
      await this.prisma.variantMedia.upsert({
        where: { variantId_role: { variantId, role } },
        create: { variantId, role, mediaUrl },
        update: { mediaUrl },
      });
    }
  }
}
