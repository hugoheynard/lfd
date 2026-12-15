import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/**
 * Les faits du carton fournisseur, sous le sujet `folie_shop_supplier_pack`.
 * Des valeurs écrites : elles gardent leur nom (`plan-stock.md`, § 11).
 */
export const SUPPLIER_PACK_FACTS = {
  declared: "folie_shop_supplier_pack.declared",
  archived: "folie_shop_supplier_pack.archived",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const SUPPLIER_PACK_SUBJECT = "folie_shop_supplier_pack";
