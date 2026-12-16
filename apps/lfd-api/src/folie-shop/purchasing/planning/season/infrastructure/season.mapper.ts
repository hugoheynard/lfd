import type {
  FolieShopSeason as SeasonRow,
  FolieShopSeasonProduct as ProductRow,
} from "../../../../../platform/database/client/client.js";
import {
  dateColumnOf,
  dayOf,
} from "../../../purchase-order/infrastructure/purchase-order.mapper.js";
import type { SeasonProduct } from "../domain/entities/season-product.js";
import type { SeasonSnapshot } from "../domain/entities/season.js";

/** Ligne → instantané de la saison, produits par identifiant. */
export function toSnapshot(
  row: SeasonRow & { readonly products: readonly ProductRow[] },
): SeasonSnapshot {
  return {
    ...headOf(row),
    products: row.products.map(toProduct).sort((a, b) => (a.productId < b.productId ? -1 : 1)),
  };
}

export function headOf(row: SeasonRow): Omit<SeasonSnapshot, "products"> {
  return {
    id: row.id,
    code: row.code,
    buyingFrom: dayOf(row.buyingFrom),
    buyingTo: dayOf(row.buyingTo),
    salesFrom: dayOf(row.salesFrom),
    salesTo: dayOf(row.salesTo),
    status: row.status,
  };
}

export function toProduct(row: ProductRow): SeasonProduct {
  const { productId, carryOver, targetPieces, referenceProductIds } = row;
  return { productId, carryOver, targetPieces, referenceProductIds };
}

export function toRow(season: Omit<SeasonSnapshot, "products">): SeasonRow {
  return {
    id: season.id,
    code: season.code,
    buyingFrom: dateColumnOf(season.buyingFrom),
    buyingTo: dateColumnOf(season.buyingTo),
    salesFrom: dateColumnOf(season.salesFrom),
    salesTo: dateColumnOf(season.salesTo),
    status: season.status,
  };
}
