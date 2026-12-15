import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/**
 * Les faits du retour au fournisseur, sous le sujet
 * `folie_shop_supplier_return` (`plan-stock.md`, § 4.8). Des valeurs écrites :
 * elles gardent leur nom. Aucun ne porte de montant.
 */
export const SUPPLIER_RETURN_FACTS = {
  drafted: "folie_shop_supplier_return.drafted",
  lineSet: "folie_shop_supplier_return.line_set",
  lineRemoved: "folie_shop_supplier_return.line_removed",
  shipped: "folie_shop_supplier_return.shipped",
  credited: "folie_shop_supplier_return.credited",
  refused: "folie_shop_supplier_return.refused",
  cancelled: "folie_shop_supplier_return.cancelled",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const SUPPLIER_RETURN_SUBJECT = "folie_shop_supplier_return";
