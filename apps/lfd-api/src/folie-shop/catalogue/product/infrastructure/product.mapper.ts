import type {
  FolieShopProduct as ProductRow,
  FolieShopProductColour as ProductColourRow,
  FolieShopProductFormat as ProductFormatRow,
  FolieShopVariant as VariantRow,
} from "../../../../platform/database/client/client.js";
import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import { localizedColumn, readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { FOLIE_SHOP_LANGUAGES } from "../../shared/domain/localized-text.js";
import { Product } from "../domain/entities/product.js";
import type { ProductFormat } from "../domain/entities/product-axes.js";
import type { ProductSnapshot } from "../domain/entities/product-snapshot.js";
import { combinationKey, type Variant } from "../domain/entities/variant.js";
import type { ProductView, VariantView } from "../domain/ports/product.reader.js";

/** Une ligne de produit avec ses axes et toutes ses déclinaisons. */
export type ProductWithParts = ProductRow & {
  readonly variants: readonly VariantRow[];
  readonly formats: readonly ProductFormatRow[];
  readonly colours: readonly ProductColourRow[];
};

/** Ce que l'adaptateur demande pour relire un produit entier. */
export const WITH_PARTS = {
  variants: { orderBy: { sequence: "asc" } },
  formats: true,
  colours: true,
} as const;

/** Ligne → agrégat. */
export function toDomain(row: ProductWithParts): Product {
  return Product.rehydrate(toSnapshot(row));
}

/** Ligne → vue de l'écran. Une ligne supprimée n'a rien à faire ici : l'appelant la filtre. */
export function toView(row: ProductWithParts): ProductView {
  const snapshot = toSnapshot(row);
  const { status } = snapshot;
  if (status === "deleted") {
    throw new CorruptedRecordError("folie_shop.product.status");
  }
  return {
    id: snapshot.id,
    code: snapshot.code,
    name: snapshot.name,
    categoryId: snapshot.categoryId,
    status,
    axes: {
      sizeChartId: snapshot.sizeChartId,
      colourIds: snapshot.colourIds,
      formats: snapshot.formats
        .filter((format) => !format.withdrawn)
        .map((format) => ({ id: format.id, label: format.label })),
    },
    defaultVariantId: snapshot.defaultVariantId,
    variants: snapshot.variants.flatMap(variantView),
  };
}

function variantView(variant: Variant): VariantView[] {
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
    },
  ];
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
  };
}

/** Agrégat → colonnes d'une déclinaison ; la clé de combinaison est `null` une fois supprimée. */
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
