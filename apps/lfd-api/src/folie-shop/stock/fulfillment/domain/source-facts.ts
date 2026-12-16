import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/** Le réglage d'une boutique pour la vente en ligne, sous le sujet de son emplacement. Une valeur écrite. */
export const WEB_SOURCE_FACTS = {
  set: "folie_shop_stock.web_source_set",
} as const satisfies Readonly<Record<string, JournalFactType>>;
