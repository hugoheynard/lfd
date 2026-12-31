import { Injectable } from "@nestjs/common";

import type { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { ShelfChanges } from "../../shared/shelf-changes/domain/ports/shelf-changes.js";
import { ALL_SHELVES } from "../../shared/shelf-changes/domain/shelf-change-scope.js";
import type { PimImage } from "../domain/entities/catalog-item.js";
import {
  CatalogVisualsProjection,
  type VariantVisuals,
} from "../domain/ports/catalog-visuals.projection.js";

/**
 * Une écriture conditionnée pour les articles qui suivent la fiche, puis une par
 * déclinaison qui a ses photos : le `where` porte la règle
 * d'ordre, et le geste est posé dans la même écriture — aucune lecture
 * préalable, donc aucune course entre deux livraisons.
 */
@Injectable()
export class PrismaCatalogVisualsProjection extends CatalogVisualsProjection {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shelves: ShelfChanges,
  ) {
    super();
  }

  async showIfNewer(
    productId: string,
    gestureId: string,
    image: PimImage | null,
    thumbnail: PimImage | null,
    variants: readonly VariantVisuals[],
  ): Promise<void> {
    const ownSkus = variants.map((variant) => variant.sku);
    const stillOlder = {
      productId,
      OR: [{ visualsGestureId: null }, { visualsGestureId: { lt: gestureId } }],
    };
    let written = await this.write(
      { ...stillOlder, ...(ownSkus.length === 0 ? {} : { sku: { notIn: ownSkus } }) },
      gestureId,
      image,
      thumbnail,
    );
    for (const own of variants) {
      written += await this.write(
        { ...stillOlder, sku: own.sku },
        gestureId,
        own.image,
        own.thumbnail,
      );
    }
    if (written > 0) {
      this.shelves.changed(ALL_SHELVES);
    }
  }

  private async write(
    where: Prisma.CatalogItemWhereInput,
    gestureId: string,
    image: PimImage | null,
    thumbnail: PimImage | null,
  ): Promise<number> {
    const { count } = await this.prisma.catalogItem.updateMany({
      where,
      data: {
        imageUrl: image?.url ?? null,
        imageAlt: image?.alt ?? null,
        imageWidth: image?.width ?? null,
        imageHeight: image?.height ?? null,
        imageFocalX: image?.focal?.x ?? null,
        imageFocalY: image?.focal?.y ?? null,
        thumbnailUrl: thumbnail?.url ?? null,
        thumbnailAlt: thumbnail?.alt ?? null,
        thumbnailWidth: thumbnail?.width ?? null,
        thumbnailHeight: thumbnail?.height ?? null,
        thumbnailFocalX: thumbnail?.focal?.x ?? null,
        thumbnailFocalY: thumbnail?.focal?.y ?? null,
        visualsGestureId: gestureId,
      },
    });
    return count;
  }
}
