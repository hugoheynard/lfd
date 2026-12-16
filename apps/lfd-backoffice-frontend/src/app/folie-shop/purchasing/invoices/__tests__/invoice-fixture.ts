import type {
  FolieShopSupplierInvoiceLineView,
  FolieShopSupplierInvoiceView,
  StaffPermission,
} from '@lfd/backoffice-contracts';

import { TSHIRT } from '../../__tests__/purchasing-fixture';

export const VALUE_READ: readonly StaffPermission[] = ['folie_shop_stock_value:read'];
export const VALUE_WRITE: readonly StaffPermission[] = [
  ...VALUE_READ,
  'folie_shop_stock_value:write',
  'folie_shop_purchasing:read',
];

/** 80 facturées sur 68 reçues, à 4,90 USD au lieu de 4,50 : deux écarts, un accepté. */
export const LINE: FolieShopSupplierInvoiceLineView = {
  orderItemId: 'item_m',
  orderId: 'po_1',
  orderReference: 'PO-TEST-0001',
  sku: 'FS-A-M',
  pieces: 80,
  unitPriceMinor: 490,
  orderedUnitPriceMinor: 450,
  totalMinor: 39_200,
  ordered: 80,
  received: 68,
  invoicedBefore: 0,
  awaitsReceipt: false,
  article: TSHIRT,
  gaps: [
    {
      kind: 'unreceived',
      pieces: 12,
      unitGapMinor: null,
      accepted: { reason: 'Perdues en mer', acceptedAt: '2020-03-02T09:00:00.000Z' },
    },
    { kind: 'price', pieces: 80, unitGapMinor: 40, accepted: null },
  ],
};

export const INVOICE: FolieShopSupplierInvoiceView = {
  id: 'inv_1',
  supplierId: 'sup_1',
  supplierName: 'Atelier Ningbo',
  number: 'F-2020-12',
  issuedOn: '2020-03-01',
  currencyCode: 'USD',
  currencyExponent: 2,
  status: 'draft',
  draftedAt: '2020-03-01T09:00:00.000Z',
  validatedAt: null,
  cancelledAt: null,
  reversedAt: null,
  reversalReason: null,
  totalMinor: 39_200,
  lines: [LINE],
  receivedNotInvoiced: [
    {
      orderItemId: 'item_c',
      orderId: 'po_1',
      orderReference: 'PO-TEST-0001',
      sku: 'FS-CAP',
      received: 50,
      invoiced: 20,
      uninvoiced: 30,
      article: null,
    },
  ],
};

/** Chaque écart est accepté : elle peut se valider. */
export const SETTLED_INVOICE: FolieShopSupplierInvoiceView = {
  ...INVOICE,
  lines: [
    {
      ...LINE,
      gaps: LINE.gaps.map((gap) => ({
        ...gap,
        accepted: { reason: 'Vu avec eux', acceptedAt: '2020-03-02T09:00:00.000Z' },
      })),
    },
  ],
};
