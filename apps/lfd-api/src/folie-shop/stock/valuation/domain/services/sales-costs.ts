import type { SalesCost, SoldCost } from "../../../channels/sales-cost.reader.js";
import type { StockMovementReason } from "../../../ledger/domain/movement-reasons.js";
import { compareCodes } from "../../../ledger/domain/services/stock-posting.js";
import type { LedgerSum } from "../ports/ledger-sums.reader.js";
import { groupBySku } from "./stock-flow.js";

/** Le coût des pièces vendues, par SKU : les sorties `sale` et `shop_sales`, en positif. */
export function salesCosts(movements: readonly LedgerSum[]): readonly SalesCost[] {
  const sold = movements.filter(({ reason }) => reason === "sale" || reason === "shop_sales");
  return [...groupBySku(sold)]
    .map(([sku, ofSku]) => {
      const online = costOf(ofSku, "sale");
      const shops = costOf(ofSku, "shop_sales");
      return { sku, online, shops, total: soldTotal([online, shops]) };
    })
    .sort((a, b) => compareCodes(a.sku, b.sku));
}

export function soldTotal(costs: readonly SoldCost[]): SoldCost {
  return costs.reduce(
    (sum, { pieces, costMillicents }) => ({
      pieces: sum.pieces + pieces,
      costMillicents: sum.costMillicents + costMillicents,
    }),
    { pieces: 0, costMillicents: 0n },
  );
}

function costOf(sums: readonly LedgerSum[], reason: StockMovementReason): SoldCost {
  return soldTotal(
    sums
      .filter((sum) => sum.reason === reason)
      .map(({ pieces, valueMillicents }) => ({
        pieces: -pieces,
        costMillicents: -valueMillicents,
      })),
  );
}
