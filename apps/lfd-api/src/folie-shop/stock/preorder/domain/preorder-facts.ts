import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import { STOCK_DURABLE_FACTS } from "../../channels/stock-facts.js";

/** Les faits de la précommande, sous le sujet de l'article. Des valeurs écrites. */
export const PREORDER_FACTS = {
  opened: "folie_shop_stock_preorder.opened",
  capChanged: "folie_shop_stock_preorder.cap_changed",
  closed: "folie_shop_stock_preorder.closed",
  served: STOCK_DURABLE_FACTS.preordersServed,
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const PREORDER_SUBJECT = "folie_shop_stock_preorder";

/** Le sujet d'un contingent : son emplacement et son article. */
export function preorderSubjectId(locationId: string, sku: string): string {
  return `${locationId}:${sku}`;
}
