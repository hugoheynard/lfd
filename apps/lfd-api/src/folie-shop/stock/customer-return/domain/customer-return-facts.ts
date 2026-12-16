import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import { STOCK_DURABLE_FACTS } from "../../channels/stock-facts.js";

/** Le fait d'un retour client, cité par son numéro. Une valeur écrite. */
export const CUSTOMER_RETURN_FACTS = {
  returned: STOCK_DURABLE_FACTS.returned,
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const CUSTOMER_RETURN_SUBJECT = "folie_shop_stock_customer_return";

/** La source de ses mouvements au registre. Une valeur écrite. */
export const CUSTOMER_RETURN_SOURCE_TYPE = "customer_return";
