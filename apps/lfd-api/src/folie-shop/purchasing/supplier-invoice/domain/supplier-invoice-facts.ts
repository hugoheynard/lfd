import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/**
 * Les faits de la facture fournisseur, sous le sujet
 * `folie_shop_supplier_invoice` (`plan-stock.md`, § 11). Des valeurs écrites :
 * elles gardent leur nom. Aucun ne porte de montant.
 */
export const SUPPLIER_INVOICE_FACTS = {
  drafted: "folie_shop_supplier_invoice.drafted",
  detailsChanged: "folie_shop_supplier_invoice.details_changed",
  lineSet: "folie_shop_supplier_invoice.line_set",
  lineRemoved: "folie_shop_supplier_invoice.line_removed",
  gapAccepted: "folie_shop_supplier_invoice.gap_accepted",
  validated: "folie_shop_supplier_invoice.validated",
  cancelled: "folie_shop_supplier_invoice.cancelled",
  reversed: "folie_shop_supplier_invoice.reversed",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const SUPPLIER_INVOICE_SUBJECT = "folie_shop_supplier_invoice";
