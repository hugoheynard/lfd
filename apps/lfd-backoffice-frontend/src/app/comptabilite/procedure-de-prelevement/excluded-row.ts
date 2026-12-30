import {
  COLLECTION_EXCLUSION_REASON_LABELS,
  type CollectionExclusionView,
  type CollectionInvoiceExclusionView,
} from '@lfd/backoffice-contracts';

/** Ce qu'un lot a écarté, tel que l'écran le montre : un bon, ou une facture libre. */
export interface ExcludedRow {
  readonly kind: 'order' | 'invoice';
  readonly id: string;
  readonly number: string;
  readonly companyName: string;
  /** ISO — la commande passée, ou la facture émise. */
  readonly at: string;
  readonly amountCents: number;
  readonly reason: string;
}

/** Les bons d'abord, puis les factures libres : deux listes servies, une seule table. */
export function excludedRows(
  orders: readonly CollectionExclusionView[],
  invoices: readonly CollectionInvoiceExclusionView[] = [],
): readonly ExcludedRow[] {
  return [
    ...orders.map((order) => ({
      kind: 'order' as const,
      id: order.orderId,
      number: order.orderNumber,
      companyName: order.companyName,
      at: order.placedAt,
      amountCents: order.amountCents,
      reason: COLLECTION_EXCLUSION_REASON_LABELS[order.reason],
    })),
    ...invoices.map((invoice) => ({
      kind: 'invoice' as const,
      id: invoice.invoiceId,
      number: invoice.invoiceNumber,
      companyName: invoice.companyName,
      at: invoice.issuedAt,
      amountCents: invoice.amountCents,
      reason: COLLECTION_EXCLUSION_REASON_LABELS[invoice.reason],
    })),
  ];
}

/** Un bon et une facture peuvent porter le même identifiant : le genre les sépare. */
export function excludedRowKey(row: ExcludedRow): string {
  return `${row.kind}-${row.id}`;
}
