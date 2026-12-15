import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/**
 * Les faits du fournisseur, sous le sujet `folie_shop_supplier`. Des valeurs
 * écrites : elles gardent leur nom (`plan-stock.md`, § 11).
 */
export const SUPPLIER_FACTS = {
  declared: "folie_shop_supplier.declared",
  detailsChanged: "folie_shop_supplier.details_changed",
  archived: "folie_shop_supplier.archived",
  restored: "folie_shop_supplier.restored",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const SUPPLIER_SUBJECT = "folie_shop_supplier";
