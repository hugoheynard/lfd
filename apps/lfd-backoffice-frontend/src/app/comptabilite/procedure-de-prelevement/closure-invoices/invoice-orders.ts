import type {
  ClosureInvoiceRowView,
  ProcedureOrderStatusView,
  ProcedureOrderView,
} from '@lfd/backoffice-contracts';

/** Une facture de la clôture et les commandes de la période qu'elle porte. */
export interface InvoiceWithOrders {
  readonly row: ClosureInvoiceRowView;
  readonly orders: readonly ProcedureOrderView[];
}

/** Les factures avec leurs commandes, et les commandes qu'aucune ne porte. */
export interface OrdersByInvoice {
  readonly invoices: readonly InvoiceWithOrders[];
  readonly others: readonly ProcedureOrderView[];
}

/**
 * **Les commandes de la période rangées sous leur facture** (Hugo,
 * 2026-12-15). Une facture émise se reconnaît à son numéro, que la commande
 * porte ; une facture à venir dit ses bons (`orderIds`). Une commande va sous
 * une seule facture ; celle qui n'en a pas (réception à confirmer, reste à
 * relivrer, devis rangé) reste dans `others` — jamais perdue.
 */
export function ordersByInvoice(
  rows: readonly ClosureInvoiceRowView[],
  orders: readonly ProcedureOrderView[],
): OrdersByInvoice {
  const byNumber = new Map(
    rows.flatMap((row) =>
      row.status === 'issued' && row.number !== null ? [[row.number, row.key] as const] : [],
    ),
  );
  const byOrder = new Map(
    rows.flatMap((row) => (row.orderIds ?? []).map((orderId) => [orderId, row.key] as const)),
  );
  const invoiceOf = (order: ProcedureOrderView): string | undefined =>
    order.invoiceNumber === null ? byOrder.get(order.orderId) : byNumber.get(order.invoiceNumber);
  return {
    invoices: rows.map((row) => ({
      row,
      orders: orders.filter((order) => invoiceOf(order) === row.key),
    })),
    others: orders.filter((order) => invoiceOf(order) === undefined),
  };
}

/** Le même rangement, réduit à un statut : une facture sans commande de ce statut disparaît. */
export function onlyStatus(
  grouped: OrdersByInvoice,
  status: ProcedureOrderStatusView | null,
): OrdersByInvoice {
  if (status === null) {
    return grouped;
  }
  const kept = (orders: readonly ProcedureOrderView[]): readonly ProcedureOrderView[] =>
    orders.filter((order) => order.status === status);
  return {
    invoices: grouped.invoices
      .map(({ row, orders }) => ({ row, orders: kept(orders) }))
      .filter(({ orders }) => orders.length > 0),
    others: kept(grouped.others),
  };
}
