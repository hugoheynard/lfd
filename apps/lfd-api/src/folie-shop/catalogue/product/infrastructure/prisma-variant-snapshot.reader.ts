import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import {
  VariantSnapshotReader,
  type VariantSnapshot,
} from "../../channels/variant-snapshot.reader.js";
import { FOLIE_SHOP_LANGUAGES, type LocalizedText } from "../../shared/domain/localized-text.js";
import { effectiveParcel } from "../domain/services/effective-parcel.js";
import { FOLIE_SHOP_VAT_RATE } from "../domain/vat.js";
import { parcelOf } from "./product.mapper.js";

const PARCEL = {
  parcelLengthMm: true,
  parcelWidthMm: true,
  parcelHeightMm: true,
  parcelWeightGrams: true,
} as const;

const SNAPSHOT_SELECT = {
  id: true,
  sku: true,
  productId: true,
  priceCents: true,
  gtin: true,
  ...PARCEL,
  product: { select: { name: true, category: { select: PARCEL } } },
  size: { select: { code: true } },
  colour: { select: { name: true } },
  format: { select: { label: true } },
} as const;

/**
 * Le lot entier en une lecture (Prisma y joint produit, catégorie, taille,
 * couleur et format, en un nombre de requêtes fixe). Le colis est le colis
 * effectif (`effectiveParcel`) ; le taux est le taux unique du catalogue.
 */
@Injectable()
export class PrismaVariantSnapshotReader extends VariantSnapshotReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async snapshotsOf(skus: readonly string[]): Promise<ReadonlyMap<string, VariantSnapshot>> {
    if (skus.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.folieShopVariant.findMany({
      where: { sku: { in: [...skus] }, status: { not: "deleted" } },
      select: SNAPSHOT_SELECT,
    });
    return new Map(
      rows.map((row) => {
        const own = parcelOf(row, "folie_shop.variant.parcel");
        const fallback = parcelOf(row.product.category, "folie_shop.category.parcel");
        const parcel = effectiveParcel({ parcel: own }, fallback)?.parcel ?? null;
        const snapshot: VariantSnapshot = {
          sku: row.sku,
          variantId: row.id,
          productId: row.productId,
          productName: localized(row.product.name, "folie_shop.product.name"),
          sizeCode: row.size?.code ?? null,
          colourName:
            row.colour === null ? null : localized(row.colour.name, "folie_shop.colour.name"),
          formatLabel:
            row.format === null ? null : localized(row.format.label, "folie_shop.format.label"),
          priceCents: row.priceCents,
          vatRateBasisPoints: FOLIE_SHOP_VAT_RATE.basisPoints,
          parcel:
            parcel === null
              ? null
              : {
                  weightGrams: parcel.weightGrams,
                  lengthMm: parcel.dimensions.lengthMm,
                  widthMm: parcel.dimensions.widthMm,
                  heightMm: parcel.dimensions.heightMm,
                },
          gtin: row.gtin,
        };
        return [row.sku, snapshot];
      }),
    );
  }
}

function localized(column: unknown, field: string): LocalizedText {
  return readLocalizedColumn(FOLIE_SHOP_LANGUAGES, column, field);
}
