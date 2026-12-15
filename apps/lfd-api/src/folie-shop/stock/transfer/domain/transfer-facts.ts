import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/**
 * Les faits du transfert, sous le sujet `folie_shop_transfer`
 * (`plan-stock.md`, § 5.7). Des valeurs écrites : elles gardent leur nom.
 * Aucun ne porte de montant.
 */
export const TRANSFER_FACTS = {
  drafted: "folie_shop_transfer.drafted",
  lineSet: "folie_shop_transfer.line_set",
  lineRemoved: "folie_shop_transfer.line_removed",
  etaChanged: "folie_shop_transfer.eta_changed",
  prepared: "folie_shop_transfer.prepared",
  reopened: "folie_shop_transfer.reopened",
  cancelled: "folie_shop_transfer.cancelled",
  picksSet: "folie_shop_transfer.picks_set",
  countCorrected: "folie_shop_transfer.count_corrected",
  scanDismissed: "folie_shop_transfer.scan_dismissed",
  shipped: "folie_shop_transfer.shipped",
  received: "folie_shop_transfer.received",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const TRANSFER_SUBJECT = "folie_shop_transfer";
