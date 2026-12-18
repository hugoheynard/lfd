import type { PayerCardGroupingEntry } from "../domain/services/card-grouping-timeline.js";
import { cardGroupingOf } from "../domain/value-objects/card-grouping.js";

/** Une ligne de `payer_card_invoicing`, telle que l'adaptateur la lit. */
export interface PayerCardInvoicingRow {
  readonly id: string;
  readonly effectiveFrom: Date;
  readonly grouping: string;
  readonly reason: string;
  readonly createdAt: Date;
  readonly createdByStaffId: string;
  readonly cancelledAt: Date | null;
  readonly cancelledByStaffId: string | null;
}

/** Ligne → segment ; un réglage inconnu en base est refusé, jamais pris pour la facture par commande. */
export function payerCardGroupingEntryOf(row: PayerCardInvoicingRow): PayerCardGroupingEntry {
  return {
    id: row.id,
    effectiveFrom: row.effectiveFrom,
    grouping: cardGroupingOf(row.grouping),
    reason: row.reason,
    createdAt: row.createdAt,
    createdByStaffId: row.createdByStaffId,
    cancelledAt: row.cancelledAt,
    cancelledByStaffId: row.cancelledByStaffId,
  };
}
