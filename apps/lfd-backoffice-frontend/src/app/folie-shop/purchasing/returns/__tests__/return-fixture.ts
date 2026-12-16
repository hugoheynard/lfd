import type {
  FolieShopSupplierReturnValueView,
  FolieShopSupplierReturnView,
  StaffPermission,
} from '@lfd/backoffice-contracts';

import { TSHIRT, WRITE } from '../../__tests__/purchasing-fixture';

/** Écrire aux achats, et lire où sont les pièces. */
export const RETURN_WRITE: readonly StaffPermission[] = [...WRITE, 'folie_shop_stock:read'];

export const RETURN: FolieShopSupplierReturnView = {
  id: 'ret_1',
  reference: 'RF-2020-3',
  supplierId: 'sup_1',
  supplierName: 'Atelier Ningbo',
  orderId: 'po_1',
  orderReference: 'PO-TEST-0001',
  status: 'draft',
  draftedAt: '2020-03-01T09:00:00.000Z',
  shippedAt: null,
  settledAt: null,
  cancelledAt: null,
  outcome: null,
  refusalReason: null,
  credit: null,
  pieces: 6,
  lines: [
    {
      position: 1,
      sku: 'FS-K7M3QT-M-03',
      article: TSHIRT,
      locationId: 'loc_q',
      locationName: 'Abîmés de Lyon',
      binId: 'bin_q',
      binCode: 'QUARANTAINE',
      pieces: 6,
      reason: 'defect',
    },
  ],
};

export const SHIPPED_RETURN: FolieShopSupplierReturnView = {
  ...RETURN,
  status: 'shipped',
  shippedAt: '2020-03-02T09:00:00.000Z',
};

/** 27 € sortis, 25 € rendus. */
export const RETURN_VALUE: FolieShopSupplierReturnValueView = {
  returnId: 'ret_1',
  reference: 'RF-2020-3',
  status: 'settled',
  lines: [
    {
      sku: 'FS-K7M3QT-M-03',
      article: TSHIRT,
      locationId: 'loc_q',
      binId: 'bin_q',
      pieces: 6,
      valueMillicents: '2700000',
    },
  ],
  shippedMillicents: '2700000',
  credit: {
    number: 'AV-9',
    issuedOn: '2020-03-10',
    currencyCode: 'USD',
    currencyExponent: 2,
    amountMinor: 2_708,
    perEuroMicros: '1083200',
    valueMillicents: '2500000',
  },
  varianceMillicents: '200000',
};
