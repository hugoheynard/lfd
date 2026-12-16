import { StockValue } from "../../../ledger/domain/entities/stock-value.js";
import type { StockPostingLine } from "../../../ledger/domain/stock-posting-line.js";
import { splitByLargestRemainder } from "../../../receipt/domain/services/largest-remainder.js";
import type { KitOrder } from "../entities/kit-order.js";
import type { KitComponent } from "../entities/kit-recipe.js";

/**
 * **Ce qu'un assemblage écrit au registre** (`plan-stock.md`, § 7.5, § 9.2) :
 * ce qui entre vaut exactement ce qui sort, au millicentime, donc le geste ne
 * crée ni ne détruit de valeur.
 *
 * @param values la valeur de chaque article, **sous verrou** : lue avant, elle
 *        aurait pu bouger, et les deux côtés ne s'égaleraient plus.
 */
export function kitPosting(
  order: KitOrder,
  values: ReadonlyMap<string, StockValue>,
): readonly StockPostingLine[] {
  const { locationId, binId } = order.toPersistence();
  const place = { locationId, binId };
  const valueOf = (sku: string): StockValue => values.get(sku) ?? StockValue.empty(sku);
  const left = order.leaving.reduce(
    (sum, { sku, quantity }) => sum + valueOf(sku).valueOf(quantity),
    0n,
  );
  const shares = splitByLargestRemainder(left, weightsOf(order.entering, valueOf));
  return [
    ...order.leaving.map(({ sku, quantity }) => ({
      ...{ kind: "exit" as const, reason: "kit_assembly" as const },
      ...{ itemRef: sku, quantity, place },
    })),
    ...order.entering.map(({ sku, quantity }, index) => ({
      ...{ kind: "entry" as const, reason: "kit_assembly" as const, unit: "piece" as const },
      ...{ itemRef: sku, quantity, place, valueMillicents: shares[index] ?? 0n },
    })),
  ];
}

/**
 * Le poids de chaque article qui entre : sa quantité à son coût moyen du
 * moment. Un seul sans coût connu fait peser tout le monde au nombre de
 * pièces : son zéro veut dire « inconnu », et il ne recevrait rien.
 */
function weightsOf(
  entering: readonly KitComponent[],
  valueOf: (sku: string) => StockValue,
): readonly bigint[] {
  const costs = entering.map(({ sku, quantity }) => valueOf(sku).averageOf(quantity).value);
  return costs.every((cost) => cost > 0n)
    ? costs
    : entering.map(({ quantity }) => BigInt(quantity));
}
