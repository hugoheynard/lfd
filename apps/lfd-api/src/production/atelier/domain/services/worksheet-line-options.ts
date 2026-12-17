import type { ProductionLineOption } from "../../../channels/commerce/day-orders.reader.js";
import { summedLineOptions } from "../../../channels/commerce/line-options-sum.js";

/** Ce que l'addition lit d'une commande : ses lignes et leurs options. */
export interface OptionedOrder {
  readonly lines: readonly {
    readonly sku: string;
    readonly options?: readonly ProductionLineOption[];
  }[];
}

/**
 * **Les options d'un article, toutes commandes confondues** — « 4 pains de
 * campagne, dont 2 tranchés » sur la fiche d'atelier
 * (`documentation/catalogue/plan-options-de-commande.md`, § 3.4). Pur.
 *
 * Additionnées par groupe et par choix, dans l'ordre où elles apparaissent ;
 * au poids, ce sont des grammes, comme la ligne. Un article sans option est
 * absent de la table. Le compte à produire n'en dépend pas.
 */
export function optionsBySku(
  orders: readonly OptionedOrder[],
): ReadonlyMap<string, readonly ProductionLineOption[]> {
  const bySku = new Map<string, ProductionLineOption[]>();
  for (const line of orders.flatMap((order) => order.lines)) {
    const options = line.options ?? [];
    if (options.length > 0) {
      bySku.set(line.sku, [...(bySku.get(line.sku) ?? []), ...options]);
    }
  }
  return new Map([...bySku].map(([sku, options]) => [sku, summedLineOptions(options)]));
}
