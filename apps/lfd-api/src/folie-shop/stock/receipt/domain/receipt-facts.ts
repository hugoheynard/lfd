import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/**
 * Les faits de la réception, sous le sujet `folie_shop_stock_receipt`
 * (`plan-stock.md`, § 11). Des valeurs écrites : elles gardent leur nom.
 * Aucun ne porte de montant ni de taux.
 */
export const RECEIPT_FACTS = {
  opened: "folie_shop_stock_receipt.opened",
  binChanged: "folie_shop_stock_receipt.bin_changed",
  countCorrected: "folie_shop_stock_receipt.count_corrected",
  scanDismissed: "folie_shop_stock_receipt.scan_dismissed",
  itemAttached: "folie_shop_stock_receipt.item_attached",
  itemOffOrder: "folie_shop_stock_receipt.item_off_order",
  rateSet: "folie_shop_stock_receipt.rate_set",
  /** Les pièces sont au stock : le nom que le plan donne au fait (§ 11). */
  received: "folie_shop_stock.received",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const RECEIPT_SUBJECT = "folie_shop_stock_receipt";
