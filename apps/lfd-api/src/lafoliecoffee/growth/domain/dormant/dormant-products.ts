import { addDays } from "@lfd/contracts";
import type { AsleepProduct, DormantProduct, DormantProductsView } from "@lfd/backoffice-contracts";

/** Un article servi, et le jour de sa dernière commande du périmètre du CA. */
export interface ServedProductTally extends DormantProduct {
  /** `null` : jamais commandé. */
  readonly lastOrderedOn: string | null;
}

/**
 * **Ce qui dort** (pur) : jamais commandé, ou dont la dernière commande est
 * passée avant `today − days`. Un produit commandé ce jour-là ou après est
 * éveillé et n'apparaît pas.
 */
export function dormantProductsOf(
  today: string,
  days: number,
  served: readonly ServedProductTally[],
): DormantProductsView {
  const since = addDays(today, -days);
  const neverOrdered: DormantProduct[] = [];
  const asleep: AsleepProduct[] = [];
  for (const { lastOrderedOn, ...product } of served) {
    if (lastOrderedOn === null) {
      neverOrdered.push(product);
    } else if (lastOrderedOn < since) {
      asleep.push({ ...product, lastOrderedOn });
    }
  }
  return {
    days,
    since,
    neverOrdered: neverOrdered.sort(
      (a, b) => a.receivedOn.localeCompare(b.receivedOn) || a.sku.localeCompare(b.sku),
    ),
    asleep: asleep.sort(
      (a, b) => a.lastOrderedOn.localeCompare(b.lastOrderedOn) || a.sku.localeCompare(b.sku),
    ),
  };
}
