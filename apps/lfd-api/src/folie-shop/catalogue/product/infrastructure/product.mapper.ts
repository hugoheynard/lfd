import type {
  FolieShopProduct as ProductRow,
  FolieShopProductColour as ProductColourRow,
  FolieShopProductFormat as ProductFormatRow,
  FolieShopProductMedia as ProductMediaRow,
  FolieShopProductSlug as ProductSlugRow,
  FolieShopVariant as VariantRow,
} from "../../../../platform/database/client/client.js";
import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import { localizedColumn, readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { FOLIE_SHOP_LANGUAGES } from "../../shared/domain/localized-text.js";
import { Parcel } from "../../shared/domain/parcel.js";
import { Product } from "../domain/entities/product.js";
import type { ProductFormat } from "../domain/entities/product-axes.js";
import type { ProductSnapshot } from "../domain/entities/product-snapshot.js";
import { combinationKey, type Variant } from "../domain/entities/variant.js";
import type { ParcelView, ProductView, VariantView } from "../domain/ports/product.reader.js";
import { effectiveParcel } from "../domain/services/effective-parcel.js";
import { Gtin } from "../domain/value-objects/gtin.js";
import { ProductionReference, SupplierReference } from "../domain/value-objects/references.js";
import { addressColumns, addressOf, addressView } from "./address.mapper.js";
import {
  fittingOf,
  fittingView,
  galleriesOf,
  garmentOf,
  garmentView,
  presentationColumns,
} from "./presentation.mapper.js";

/** Une ligne de produit avec ses axes et toutes ses déclinaisons. */
export type ProductWithParts = ProductRow & {
  readonly variants: readonly VariantRow[];
  readonly formats: readonly ProductFormatRow[];
  readonly colours: readonly ProductColourRow[];
  readonly media: readonly ProductMediaRow[];
  readonly slugs: readonly ProductSlugRow[];
};

/** Ce que l'adaptateur demande pour relire un produit entier. */
export const WITH_PARTS = {
  variants: { orderBy: { sequence: "asc" } },
  formats: true,
  colours: true,
  media: true,
  slugs: { orderBy: { slug: "asc" } },
} as const;

/** Ligne → agrégat. */
export function toDomain(row: ProductWithParts): Product {
  return Product.rehydrate(toSnapshot(row));
}

/** Les quatre colonnes d'un colis, telles que la déclinaison et la catégorie les rangent. */
export interface ParcelColumns {
  readonly parcelLengthMm: number | null;
  readonly parcelWidthMm: number | null;
  readonly parcelHeightMm: number | null;
  readonly parcelWeightGrams: number | null;
}

/**
 * Ligne → vue de l'écran, avec le colis par défaut de sa catégorie pour dire
 * le colis effectif de chaque déclinaison. Une ligne supprimée n'a rien à
 * faire ici : l'appelant la filtre. Le nom de la catégorie, l'appelant le lit
 * dans la même requête.
 */
export function toView(
  row: ProductWithParts,
  categoryParcel: ParcelColumns,
): Omit<ProductView, "categoryName"> {
  const snapshot = toSnapshot(row);
  const { status } = snapshot;
  if (status === "deleted") {
    throw new CorruptedRecordError("folie_shop.product.status");
  }
  const categoryDefault = parcelOf(categoryParcel, "folie_shop.category.parcel");
  const reference = snapshot.productionReference;
  return {
    id: snapshot.id,
    code: snapshot.code,
    name: snapshot.name,
    categoryId: snapshot.categoryId,
    status,
    productionReference:
      reference === null ? null : { reference: reference.reference, workshop: reference.workshop },
    axes: {
      sizeChartId: snapshot.sizeChartId,
      colourIds: snapshot.colourIds,
      formats: snapshot.formats
        .filter((format) => !format.withdrawn)
        .map((format) => ({ id: format.id, label: format.label })),
    },
    defaultVariantId: snapshot.defaultVariantId,
    variants: snapshot.variants.flatMap((variant) => variantView(variant, categoryDefault)),
    garment: garmentView(snapshot.garment),
    fitting: fittingView(snapshot.fitting),
    media: {
      gallery: snapshot.galleries.general,
      colours: snapshot.colourIds.flatMap((colourId) => {
        const images = snapshot.galleries.colour(colourId);
        return images.length === 0 ? [] : [{ colourId, images }];
      }),
    },
    ...addressView(snapshot),
  };
}

function variantView(variant: Variant, categoryDefault: Parcel | null): VariantView[] {
  const { status } = variant;
  if (status === "deleted") {
    return [];
  }
  return [
    {
      id: variant.id,
      sku: variant.sku,
      sizeId: variant.sizeId,
      colourId: variant.colourId,
      formatId: variant.formatId,
      priceCents: variant.priceCents,
      status,
      parcel: variant.parcel === null ? null : parcelView(variant.parcel),
      effectiveParcel: effectiveParcelView(variant, categoryDefault),
      gtin: variant.gtin?.value ?? null,
      supplierReference:
        variant.supplierReference === null
          ? null
          : {
              supplier: variant.supplierReference.supplier,
              reference: variant.supplierReference.reference,
            },
    },
  ];
}

function effectiveParcelView(variant: Variant, categoryDefault: Parcel | null) {
  const effective = effectiveParcel(variant, categoryDefault);
  return effective === null ? null : { ...parcelView(effective.parcel), source: effective.source };
}

function parcelView(parcel: Parcel): ParcelView {
  return {
    lengthMm: parcel.dimensions.lengthMm,
    widthMm: parcel.dimensions.widthMm,
    heightMm: parcel.dimensions.heightMm,
    weightGrams: parcel.weightGrams,
  };
}

/** Quatre colonnes ou aucune ; une ligne à moitié décrite est corrompue (la base l'interdit). */
export function parcelOf(columns: ParcelColumns, field: string): Parcel | null {
  const { parcelLengthMm, parcelWidthMm, parcelHeightMm, parcelWeightGrams } = columns;
  if (
    parcelLengthMm === null ||
    parcelWidthMm === null ||
    parcelHeightMm === null ||
    parcelWeightGrams === null
  ) {
    const values = [parcelLengthMm, parcelWidthMm, parcelHeightMm, parcelWeightGrams];
    if (values.some((value) => value !== null)) {
      throw new CorruptedRecordError(field);
    }
    return null;
  }
  return Parcel.of({
    lengthMm: parcelLengthMm,
    widthMm: parcelWidthMm,
    heightMm: parcelHeightMm,
    weightGrams: parcelWeightGrams,
  });
}

function toSnapshot(row: ProductWithParts): ProductSnapshot {
  return {
    id: row.id,
    code: row.code,
    name: readLocalizedColumn(FOLIE_SHOP_LANGUAGES, row.name, "folie_shop.product.name"),
    categoryId: row.categoryId,
    status: row.status,
    sizeChartId: row.sizeChartId,
    colourIds: inAxisOrder(row.colours).map((colour) => colour.colourId),
    formats: formatsOf(row.formats),
    variants: [...row.variants].sort((a, b) => a.sequence - b.sequence).map(variantOf),
    defaultVariantId: row.defaultVariantId,
    priceChanges: [],
    productionReference:
      row.productionReference === null
        ? null
        : ProductionReference.of(row.productionReference, row.workshop),
    garment: garmentOf(row),
    fitting: fittingOf(row),
    galleries: galleriesOf(row.media),
    ...addressOf(row, row.slugs),
  };
}

/** Les formats de l'axe dans l'ordre, puis les retirés. */
function formatsOf(rows: readonly ProductFormatRow[]): ProductFormat[] {
  const declared = inAxisOrder(rows).map((row) => formatOf(row, false));
  const withdrawn = rows.filter((row) => row.position === null).map((row) => formatOf(row, true));
  return [...declared, ...withdrawn];
}

function formatOf(row: ProductFormatRow, withdrawn: boolean): ProductFormat {
  return {
    id: row.id,
    label: readLocalizedColumn(FOLIE_SHOP_LANGUAGES, row.label, "folie_shop.product_format.label"),
    withdrawn,
  };
}

/** Les lignes encore dans l'axe, par position. */
function inAxisOrder<T extends { readonly position: number | null }>(rows: readonly T[]): T[] {
  return rows
    .filter((row) => row.position !== null)
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
}

function variantOf(row: VariantRow): Variant {
  return {
    id: row.id,
    sku: row.sku,
    sequence: row.sequence,
    sizeId: row.sizeId,
    colourId: row.colourId,
    formatId: row.formatId,
    priceCents: row.priceCents,
    status: row.status,
    parcel: parcelOf(row, "folie_shop.variant.parcel"),
    gtin: row.gtin === null ? null : Gtin.of(row.gtin),
    supplierReference:
      row.supplierName === null || row.supplierReference === null
        ? null
        : SupplierReference.of(row.supplierName, row.supplierReference),
  };
}

/** Agrégat → colonnes de la ligne du produit (la déclinaison par défaut s'écrit après elles). */
export function productColumns(snapshot: ProductSnapshot) {
  return {
    code: snapshot.code,
    name: localizedColumn(FOLIE_SHOP_LANGUAGES, snapshot.name),
    categoryId: snapshot.categoryId,
    sizeChartId: snapshot.sizeChartId,
    status: snapshot.status,
    productionReference: snapshot.productionReference?.reference ?? null,
    workshop: snapshot.productionReference?.workshop ?? null,
    ...presentationColumns(snapshot.garment, snapshot.fitting),
    ...addressColumns(snapshot),
  };
}

/**
 * Agrégat → colonnes d'une déclinaison ; la clé de combinaison et celle du
 * code-barres sont `null` une fois supprimée.
 */
export function variantColumns(productId: string, variant: Variant) {
  return {
    productId,
    sku: variant.sku,
    sequence: variant.sequence,
    sizeId: variant.sizeId,
    colourId: variant.colourId,
    formatId: variant.formatId,
    combinationKey: variant.status === "deleted" ? null : combinationKey(variant),
    priceCents: variant.priceCents,
    status: variant.status,
    parcelLengthMm: variant.parcel?.dimensions.lengthMm ?? null,
    parcelWidthMm: variant.parcel?.dimensions.widthMm ?? null,
    parcelHeightMm: variant.parcel?.dimensions.heightMm ?? null,
    parcelWeightGrams: variant.parcel?.weightGrams ?? null,
    gtin: variant.gtin?.value ?? null,
    gtinKey: variant.status === "deleted" ? null : (variant.gtin?.key ?? null),
    supplierName: variant.supplierReference?.supplier ?? null,
    supplierReference: variant.supplierReference?.reference ?? null,
  };
}

/** Agrégat → colonnes d'un format ; un format retiré n'a plus de position. */
export function formatColumns(snapshot: ProductSnapshot) {
  const declared = snapshot.formats.filter((format) => !format.withdrawn);
  return snapshot.formats.map((format) => ({
    id: format.id,
    productId: snapshot.id,
    label: localizedColumn(FOLIE_SHOP_LANGUAGES, format.label),
    position: format.withdrawn ? null : declared.indexOf(format),
  }));
}
