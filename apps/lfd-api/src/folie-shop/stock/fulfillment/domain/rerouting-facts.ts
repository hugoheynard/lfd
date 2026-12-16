import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import { STOCK_DURABLE_FACTS } from "../../channels/stock-facts.js";

/** Ce qu'une ligne de commande devient quand sa source n'a plus ses pièces. Des valeurs écrites. */
export const REROUTING_FACTS = {
  rerouted: STOCK_DURABLE_FACTS.orderLineRerouted,
  unserved: STOCK_DURABLE_FACTS.orderLineUnserved,
} as const satisfies Readonly<Record<string, JournalFactType>>;

/** Le sujet : la ligne de commande, par sa référence opaque. */
export const ORDER_LINE_SUBJECT = "folie_shop_stock_order_line";
