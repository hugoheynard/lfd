import type { StockOnHand } from "../../channels/stock-on-hand.reader.js";
import type { BinStock } from "../domain/ports/bin-stock.reader.js";
import type { BinHolding } from "../domain/services/take-from-bins.js";

/** Le stock d'un SKU à un emplacement, et ses adresses, par code. */
export interface StockWithBins extends StockOnHand {
  readonly bins: readonly BinHolding[];
}

export function withBins(
  onHand: readonly StockOnHand[],
  bins: readonly BinStock[],
): readonly StockWithBins[] {
  const keyOf = (stock: { readonly locationId: string; readonly sku: string }): string =>
    `${stock.locationId}\u0000${stock.sku}`;
  const byHolder = new Map<string, BinHolding[]>();
  for (const bin of bins) {
    const { binId, binCode, quantity } = bin;
    const held = byHolder.get(keyOf(bin)) ?? [];
    held.push({ binId, binCode, quantity });
    byHolder.set(keyOf(bin), held);
  }
  return onHand.map((stock) => ({ ...stock, bins: byHolder.get(keyOf(stock)) ?? [] }));
}
