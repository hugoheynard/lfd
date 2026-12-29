import type {
  ManualInvoiceSummaryView,
  ManualQuoteState,
  ManualQuoteSummaryView,
} from '@lfd/backoffice-contracts';

import { QUOTE_STATE_LABELS } from './manual-quote-format';

/** L'état d'une ligne : celui du devis, ou `issued` — une facture saisie sans devis. */
export type ManualDocumentState = ManualQuoteState | 'issued';

export const DOCUMENT_STATE_LABELS: Readonly<Record<ManualDocumentState, string>> = {
  ...QUOTE_STATE_LABELS,
  issued: 'Facture émise',
};

/** Une pièce citée : son numéro et sa fiche. */
export interface ManualDocumentRef {
  readonly id: string;
  readonly number: string;
}

/** Un devis, sa facture, ou les deux sur la même ligne. */
export interface ManualDocumentRow {
  readonly key: string;
  readonly quote: ManualDocumentRef | null;
  readonly invoice: ManualDocumentRef | null;
  readonly state: ManualDocumentState;
  /** Le jour de la facture, sinon celui du devis (`AAAA-MM-JJ`). */
  readonly date: string;
  readonly buyerName: string;
  readonly buyerKind: ManualQuoteSummaryView['buyerKind'];
  readonly entity: { readonly id: string; readonly name: string };
  /** Le choix comptable : une activité, « À ranger » ou « Hors circuits ». */
  readonly ledger: string;
  readonly totalTtcCents: number;
  readonly creditNotes: readonly string[];
}

export interface ManualDocumentFilter {
  readonly state: ManualDocumentState | null;
  readonly entityId: string | null;
  /** Un morceau du nom de l'acheteur, ou d'un numéro. */
  readonly text: string;
}

const nameOf = (named: { readonly id: string; readonly name: string | null }): string =>
  named.name ?? named.id;

/**
 * **Les devis et les factures libres, en une liste** (décidé par Hugo le
 * 2026-12-29 : c'est le même concept). Un devis facturé et sa facture tiennent
 * sur une ligne ; les plus récents d'abord. Le montant est celui de la facture
 * quand elle existe : ils sont égaux, elle fait foi.
 */
export function manualDocumentRows(
  quotes: readonly ManualQuoteSummaryView[],
  invoices: readonly ManualInvoiceSummaryView[],
): readonly ManualDocumentRow[] {
  const byId = new Map(invoices.map((invoice) => [invoice.id, invoice]));
  const quoted = new Set(quotes.flatMap(({ invoice }) => (invoice === null ? [] : [invoice.id])));
  const rows = [
    ...quotes.map((quote) =>
      rowOf(quote, quote.invoice === null ? null : (byId.get(quote.invoice.id) ?? null)),
    ),
    ...invoices.filter(({ id }) => !quoted.has(id)).map(invoiceRow),
  ];
  return rows.sort((a, b) => b.date.localeCompare(a.date) || b.key.localeCompare(a.key));
}

function rowOf(
  quote: ManualQuoteSummaryView,
  invoice: ManualInvoiceSummaryView | null,
): ManualDocumentRow {
  const cited = quote.invoice;
  return {
    key: quote.id,
    quote: { id: quote.id, number: quote.number },
    invoice: cited === null ? null : { id: cited.id, number: cited.number ?? cited.id },
    state: quote.state,
    date: invoice?.issuedOn ?? quote.createdOn,
    buyerName: quote.buyerName,
    buyerKind: quote.buyerKind,
    entity: { id: quote.legalEntity.id, name: nameOf(quote.legalEntity) },
    ledger: nameOf((invoice ?? quote).activity),
    totalTtcCents: invoice?.totalTtcCents ?? quote.totalTtcCents,
    creditNotes: (invoice?.creditNotes ?? []).map(({ number }) => number),
  };
}

function invoiceRow(invoice: ManualInvoiceSummaryView): ManualDocumentRow {
  return {
    key: invoice.id,
    quote: null,
    invoice: { id: invoice.id, number: invoice.number },
    state: 'issued',
    date: invoice.issuedOn,
    buyerName: invoice.buyerName,
    buyerKind: invoice.buyerKind,
    entity: { id: invoice.legalEntity.id, name: nameOf(invoice.legalEntity) },
    ledger: nameOf(invoice.activity),
    totalTtcCents: invoice.totalTtcCents,
    creditNotes: invoice.creditNotes.map(({ number }) => number),
  };
}

export function filteredDocuments(
  rows: readonly ManualDocumentRow[],
  { state, entityId, text }: ManualDocumentFilter,
): readonly ManualDocumentRow[] {
  const wanted = text.trim().toLocaleLowerCase('fr');
  return rows.filter(
    (row) =>
      (state === null || row.state === state) &&
      (entityId === null || row.entity.id === entityId) &&
      (wanted === '' ||
        [row.buyerName, row.quote?.number ?? '', row.invoice?.number ?? ''].some((value) =>
          value.toLocaleLowerCase('fr').includes(wanted),
        )),
  );
}
