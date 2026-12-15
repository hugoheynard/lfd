import type { Labelled } from "../../../catalogue/channels/index.js";
import type { SoldCost } from "../../channels/sales-cost.reader.js";
import type { StockAmount, StockFlow } from "../../channels/stock-valuation.reader.js";
import type { CurrentStockValueView } from "../application/get-current-stock-value.js";
import type { ItemStockValueView } from "../application/get-item-stock-value.js";
import type { PastStockValueView } from "../application/get-past-stock-value.js";
import type { StockValuationView } from "../application/get-stock-valuation.js";
import type { CostVariancesView } from "../application/list-cost-variances.js";
import type { LossesView } from "../application/list-losses.js";
import type { SalesCostsView } from "../application/list-sales-costs.js";

/**
 * Les valeurs telles que les routes les rendent : les millicentimes en texte,
 * exacts au-delà de 2⁵³.
 */

/** Ce qui porte une valeur, la valeur en texte. */
type Valued<T> = Omit<T, "valueMillicents"> & { readonly valueMillicents: string };

function valued<T extends { readonly valueMillicents: bigint }>(line: T): Valued<T> {
  return { ...line, valueMillicents: String(line.valueMillicents) };
}

const amount = ({ pieces, valueMillicents }: StockAmount) => valued({ pieces, valueMillicents });

const cost = ({ pieces, costMillicents }: SoldCost) => ({
  pieces,
  costMillicents: String(costMillicents),
});

const flow = (moved: StockFlow) => ({
  opening: amount(moved.opening),
  entries: amount(moved.entries),
  exits: amount(moved.exits),
  losses: amount(moved.losses),
  revaluationsMillicents: String(moved.revaluationsMillicents),
  closing: amount(moved.closing),
  variationMillicents: String(moved.variationMillicents),
  costVariancesMillicents: String(moved.costVariancesMillicents),
});

export const currentBody = ({ total, locations, count, items }: CurrentStockValueView) => ({
  total: amount(total),
  locations: locations.map(valued),
  count,
  items: items.map((item) => ({ ...valued(item), locations: item.locations.map(valued) })),
});
export type CurrentStockValueBody = ReturnType<typeof currentBody>;

export const itemBody = (item: Labelled<ItemStockValueView>) => ({
  ...valued(item),
  averageMillicents: item.averageMillicents === null ? null : String(item.averageMillicents),
  locations: item.locations.map(valued),
});
export type ItemStockValueBody = ReturnType<typeof itemBody>;

export const pastBody = ({ day, total, count, items }: PastStockValueView) => ({
  day,
  total: amount(total),
  count,
  items: items.map(valued),
});
export type PastStockValueBody = ReturnType<typeof pastBody>;

export const valuationBody = ({ from, to, totals, count, items }: StockValuationView) => ({
  from,
  to,
  totals: flow(totals),
  count,
  items: items.map((item) => ({ sku: item.sku, article: item.article, ...flow(item) })),
});
export type StockValuationBody = ReturnType<typeof valuationBody>;

export const salesCostsBody = (view: SalesCostsView) => ({
  from: view.from,
  to: view.to,
  online: cost(view.online),
  shops: cost(view.shops),
  total: cost(view.total),
  count: view.count,
  items: view.items.map((item) => ({
    sku: item.sku,
    article: item.article,
    online: cost(item.online),
    shops: cost(item.shops),
    total: cost(item.total),
  })),
});
export type SalesCostsBody = ReturnType<typeof salesCostsBody>;

export const lossesBody = ({ from, to, total, count, items }: LossesView) => ({
  ...{ from, to, count },
  total: amount(total),
  items: items.map(valued),
});
export type LossesBody = ReturnType<typeof lossesBody>;

export const variancesBody = (view: CostVariancesView) => ({
  from: view.from,
  to: view.to,
  totalMillicents: String(view.totalMillicents),
  count: view.count,
  items: view.items.map((item) => ({ ...item, amountMillicents: String(item.amountMillicents) })),
});
export type CostVariancesBody = ReturnType<typeof variancesBody>;
