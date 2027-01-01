import type {
  InvoiceRecapEntityView,
  InvoiceRecapRowView,
  InvoiceRecapShareKind,
  InvoiceRecapSummaryView,
} from "@lfd/backoffice-contracts";

import type { RecapInvoice } from "../domain/ports/invoice-recap.reader.js";
import { recapTotalsOf } from "./invoice-recap-support.js";

/** L'ordre des moyens dans la répartition ; les avoirs, négatifs, ferment la liste. */
const SHARE_ORDER: readonly InvoiceRecapShareKind[] = [
  "bank_transfer",
  "sepa_debit",
  "none",
  "card",
  "credit_note",
];

/** Les entités qui ont émis dans le mois, par nom ; le nom est celui de leur dernière pièce. */
export function recapEntitiesOf(read: readonly RecapInvoice[]): readonly InvoiceRecapEntityView[] {
  const names = new Map(
    read.map(({ invoice }) => {
      const { seller } = invoice.toState();
      return [seller.legalEntityId, seller.name] as const;
    }),
  );
  return [...names]
    .map(([legalEntityId, name]) => ({ legalEntityId, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

/** Les chiffres du mois ; la somme des parts est toujours le net. */
export function recapSummaryOf(rows: readonly InvoiceRecapRowView[]): InvoiceRecapSummaryView {
  const { netTtcCents, unpaidTtcCents } = recapTotalsOf(rows);
  const creditNoteCount = rows.filter((row) => row.kind === "credit_note").length;
  const shares = new Map<InvoiceRecapShareKind, number>();
  for (const row of rows) {
    const isCreditNote = row.kind === "credit_note";
    const kind = isCreditNote ? "credit_note" : row.paymentMeans;
    const signed = isCreditNote ? -row.totalTtcCents : row.totalTtcCents;
    shares.set(kind, (shares.get(kind) ?? 0) + signed);
  }
  return {
    invoiceCount: rows.length - creditNoteCount,
    creditNoteCount,
    netTtcCents,
    settledTtcCents: netTtcCents - unpaidTtcCents,
    unpaidTtcCents,
    unpaidCount: rows.filter((row) => row.settlement === "unpaid").length,
    shares: SHARE_ORDER.flatMap((kind) => {
      const totalTtcCents = shares.get(kind);
      return totalTtcCents === undefined ? [] : [{ kind, totalTtcCents }];
    }),
  };
}
