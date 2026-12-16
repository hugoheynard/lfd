import { signal } from '@angular/core';
import type {
  FolieShopArticleLabelView,
  FolieShopReceiptView,
  FolieShopScanCondition,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { vi } from 'vitest';

import { PermissionsStore } from '../../../../auth/permissions.store';
import type { QueuedReading } from '../../scan/data/scan-reading';
import { ReceiptDesk } from '../data/receipt-desk';

export const STOCK_WRITE: readonly StaffPermission[] = [
  'folie_shop_stock:read',
  'folie_shop_stock:write',
];

/** « T-shirt, M, Noir » ; les autres articles sont inconnus du catalogue. */
export const ARTICLE: FolieShopArticleLabelView = {
  productId: 'prd_1',
  productName: { fr: 'T-shirt' },
  sizeCode: 'M',
  colourName: { fr: 'Noir' },
};

/** Un article sur deux commandes, un article complet, un non annoncé, un code inconnu. */
export const RECEIPT: FolieShopReceiptView = {
  id: 'rcp_1',
  shipmentId: 'shp_1',
  shipmentReference: 'MSKU-1',
  warehouseId: 'loc_w',
  binId: 'bin_g',
  status: 'counting',
  openedAt: '2020-03-01T09:00:00.000Z',
  validatedAt: null,
  lines: [
    line('l1', 'FS-A-M', 'PO-1', 10, 10, 0),
    line('l2', 'FS-A-M', 'PO-2', 5, 1, 1),
    line('l3', 'FS-B-S', 'PO-1', 4, 4, 0),
  ],
  unexpected: [{ sku: 'FS-X-L', good: 2, damaged: 0, offOrder: false, article: null }],
  setAside: [{ scanId: 's9', code: '999', outcome: 'unknown_code', condition: 'good' }],
  missingRates: ['USD'],
};

/** Tout est traité : elle peut se valider. */
export const READY: FolieShopReceiptView = {
  ...RECEIPT,
  unexpected: [],
  setAside: [],
  missingRates: [],
};

function line(
  id: string,
  sku: string,
  orderReference: string,
  expected: number,
  good: number,
  damaged: number,
) {
  return {
    id,
    orderItemId: `item_${id}`,
    orderReference,
    supplierName: 'Atelier Ningbo',
    sku,
    expected,
    good,
    damaged,
    gap: good + damaged - expected,
    attached: false,
    article: sku === 'FS-A-M' ? ARTICLE : null,
  };
}

export function queued(
  code: string,
  condition: FolieShopScanCondition = 'good',
  scanId = `scan_${code}`,
): QueuedReading {
  return {
    scanId,
    sessionId: 'receipt:rcp_1',
    userId: 'u1',
    userName: 'Ana Petit',
    code,
    readAt: '2020-03-01T09:00:00.000Z',
    context: { condition },
    position: 1,
  };
}

/** La réception vue d'une carte : ce qui attend, ce qui retient, et la relecture demandée. */
export function deskDouble(receipt: FolieShopReceiptView = RECEIPT) {
  const desk = {
    receipt: signal<FolieShopReceiptView | null>(receipt),
    waiting: signal<readonly QueuedReading[]>([]),
    holdsBack: signal<string | null>(null),
    stale: signal(false),
    verdict: signal(null),
    refresh: vi.fn(async () => undefined),
    scan: vi.fn(async () => undefined),
  };
  return { desk, provider: { provide: ReceiptDesk, useValue: desk } };
}

/** Un panneau qui se ferme aussitôt sur `result`. */
export function panelsDouble(result: unknown) {
  const open = vi.fn((_panel: unknown, _config: { readonly data: unknown }) => ({
    closed: Promise.resolve(result),
  }));
  return { open, provider: { provide: FoldPanelHostService, useValue: { open } } };
}

/** Les droits d'une spec, et la personne connectée. */
export function grantReceiving(granted: readonly StaffPermission[]) {
  return {
    provide: PermissionsStore,
    useValue: {
      can: (permission: StaffPermission) => granted.includes(permission),
      identity: () => ({ id: 'u1', firstName: 'Ana', lastName: 'Petit' }),
    },
  };
}
