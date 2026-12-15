import type { ClosureInvoiceRowView, ProcedureOrderView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { onlyStatus, ordersByInvoice } from './invoice-orders';

function row(over: Partial<ClosureInvoiceRowView>): ClosureInvoiceRowView {
  return {
    key: 'k',
    payerCompanyId: 'c',
    tradeName: '',
    legalName: 'Chalet SAS',
    day: null,
    dayKind: 'planned',
    orderCount: 1,
    htCents: 0,
    vatCents: 0,
    ttcCents: 0,
    status: 'to_issue',
    number: null,
    orderBlockers: [],
    payerBlockers: [],
    retainedMessage: null,
    notice: null,
    ...over,
  };
}

function order(orderId: string, over: Partial<ProcedureOrderView> = {}): ProcedureOrderView {
  return {
    orderId,
    orderNumber: `ORD-${orderId}`,
    companyName: 'Chalet SAS',
    tradeName: '',
    serviceDay: null,
    fulfillmentMethod: 'pickup',
    totalCents: 100,
    status: 'receipt_confirmed',
    invoiceNumber: null,
    remainderPlannedOn: null,
    ...over,
  };
}

const ids = (orders: readonly ProcedureOrderView[]): string[] => orders.map((o) => o.orderId);

const ROWS = [
  row({ key: 'issued', status: 'issued', number: 'FA-1', orderIds: [] }),
  row({ key: 'next', orderIds: ['b', 'c'] }),
];
const ORDERS = [
  order('a', { status: 'invoiced', invoiceNumber: 'FA-1' }),
  order('b'),
  order('c'),
  order('d', { status: 'receipt_to_confirm' }),
  order('e', { status: 'invoiced', invoiceNumber: 'FA-AILLEURS' }),
];

describe('ordersByInvoice — chaque commande sous sa facture', () => {
  it('range une émise par son numéro, une à venir par ses bons, et garde le reste à part', () => {
    const grouped = ordersByInvoice(ROWS, ORDERS);

    expect(grouped.invoices.map(({ row: r, orders }) => [r.key, ids(orders)])).toEqual([
      ['issued', ['a']],
      ['next', ['b', 'c']],
    ]);
    expect(ids(grouped.others)).toEqual(['d', 'e']);
  });

  it('ne perd aucune commande quand le serveur ne dit pas encore les bons', () => {
    const grouped = ordersByInvoice([row({ key: 'next' })], [order('b')]);

    expect(ids(grouped.others)).toEqual(['b']);
  });
});

describe('onlyStatus — un chiffre clé filtre les commandes et leurs factures', () => {
  it('ne garde que les factures qui ont une commande de ce statut', () => {
    const grouped = onlyStatus(ordersByInvoice(ROWS, ORDERS), 'receipt_confirmed');

    expect(grouped.invoices.map(({ row: r }) => r.key)).toEqual(['next']);
    expect(grouped.others).toEqual([]);
  });

  it('rend tout sans filtre', () => {
    const grouped = ordersByInvoice(ROWS, ORDERS);
    expect(onlyStatus(grouped, null)).toBe(grouped);
  });
});
