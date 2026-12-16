import type { FolieShopPurchaseOrderPricingView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { ORDER } from '../../__tests__/purchasing-fixture';
import { invoiceableRows, typedLines } from './invoiceable-rows';

const PRICING: FolieShopPurchaseOrderPricingView = {
  orderId: 'po_1',
  reference: 'PO-TEST-0001',
  currencyCode: 'USD',
  exponent: 2,
  lines: [{ lineId: 'line_1', position: 1, pieces: 120, unitPriceMinor: 450, totalMinor: 54_000 }],
  totalMinor: null,
};

describe('invoiceableRows', () => {
  it('donne à chaque article d’un carton le prix de sa ligne', () => {
    expect(
      invoiceableRows(ORDER, PRICING).map(({ sku, received, unitPriceMinor }) => [
        sku,
        received,
        unitPriceMinor,
      ]),
    ).toEqual([
      ['FS-A-S', 0, 450],
      ['FS-A-M', 12, 450],
      ['FS-CAP', 0, null],
    ]);
  });
});

describe('typedLines', () => {
  const rows = invoiceableRows(ORDER, PRICING);

  it('ne garde que ce qui a une quantité, en entiers', () => {
    const typed = new Map([
      ['item_m', { pieces: 12, price: '4,9' }],
      ['item_s', { pieces: 0, price: '4,50' }],
    ]);
    expect(typedLines(rows, typed, 2)).toEqual([
      { orderItemId: 'item_m', pieces: 12, unitPriceMinor: 490 },
    ]);
  });

  it('un prix vide ou illisible retient tout l’envoi', () => {
    expect(typedLines(rows, new Map([['item_c', { pieces: 3, price: '' }]]), 2)).toBeNull();
  });
});
