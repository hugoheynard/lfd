import { computed, signal } from '@angular/core';
import type { FolieShopPickingListView, FolieShopTransferView } from '@lfd/backoffice-contracts';
import { vi } from 'vitest';

import type { QueuedReading } from '../../scan/data/scan-reading';
import type { ScanVerdict } from '../../scan/data/scan-verdict';
import { TransferDesk } from '../data/transfer-desk';

function line(sku: string, quantity: number, picked = 0, counted = 0) {
  return {
    sku,
    quantity,
    picked,
    counted,
    received: null,
    lost: null,
    lossReason: null,
    article: null,
  };
}

export const DRAFT: FolieShopTransferView = {
  id: 'trf_1',
  reference: 'TR-2020-7',
  origin: { id: 'loc_w', name: 'Entrepôt de Lyon', kind: 'warehouse' },
  destination: { id: 'loc_s', name: 'Boutique d’Annecy', kind: 'shop' },
  status: 'draft',
  expectedArrivalOn: '2020-03-10',
  late: false,
  receivingBinId: null,
  draftedAt: '2020-03-01T09:00:00.000Z',
  preparedAt: null,
  shippedAt: null,
  receivedAt: null,
  cancelledAt: null,
  lines: [line('FS-A-M', 5), line('FS-B-S', 2)],
  unexpected: [],
  setAside: [],
};

/** Rien n'est encore pris en entier : 3 sur 5, et 2 sur 2. */
export const PREPARED: FolieShopTransferView = {
  ...DRAFT,
  status: 'prepared',
  preparedAt: '2020-03-02T09:00:00.000Z',
  lines: [line('FS-A-M', 5, 3), line('FS-B-S', 2, 2)],
};

export const ALL_PICKED: FolieShopTransferView = {
  ...PREPARED,
  lines: [line('FS-A-M', 5, 5), line('FS-B-S', 2, 2)],
};

/** Arrivé : 4 sur 5, et 2 sur 2. */
export const SHIPPED: FolieShopTransferView = {
  ...ALL_PICKED,
  status: 'shipped',
  shippedAt: '2020-03-03T09:00:00.000Z',
  lines: [line('FS-A-M', 5, 5, 4), line('FS-B-S', 2, 2, 2)],
};

export const PICKING_LIST: FolieShopPickingListView = {
  transferId: 'trf_1',
  reference: 'TR-2020-7',
  stops: [
    { binId: 'bin_a', binCode: 'A-03-2', sku: 'FS-A-M', picked: 3, toPick: 1, article: null },
    { binId: 'bin_a', binCode: 'A-03-2', sku: 'FS-B-S', picked: 2, toPick: 0, article: null },
  ],
  missing: [{ sku: 'FS-A-M', quantity: 1, article: null }],
};

export const BINS = [
  { id: 'bin_a', code: 'A-03-2' },
  { id: 'bin_g', code: 'GENERAL' },
];

export function queued(code: string, binId?: string): QueuedReading {
  return {
    scanId: `scan_${code}`,
    sessionId: 'transfer:trf_1:picking',
    userId: 'u1',
    userName: 'Ana Petit',
    code,
    readAt: '2020-03-01T09:00:00.000Z',
    context: binId === undefined ? {} : { binId },
    position: 1,
  };
}

/** Le transfert vu d'une carte : ce qui attend, ce qui retient, et la relecture demandée. */
export function deskDouble(transfer: FolieShopTransferView) {
  const held = signal<string | null>(null);
  const desk = {
    transfer: signal<FolieShopTransferView | null>(transfer),
    pickingList: signal<FolieShopPickingListView | null>(PICKING_LIST),
    waiting: signal<readonly QueuedReading[]>([]),
    holdsBack: held,
    cancelHeld: computed(() => held()),
    stale: signal(false),
    verdict: signal<ScanVerdict | null>(null),
    refresh: vi.fn(async () => undefined),
    scan: vi.fn(async (_code: string, _binId: string | null) => undefined),
    say: vi.fn((_verdict: ScanVerdict) => undefined),
  };
  return { desk, provider: { provide: TransferDesk, useValue: desk } };
}
