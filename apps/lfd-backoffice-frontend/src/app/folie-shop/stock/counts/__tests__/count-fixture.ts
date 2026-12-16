import { signal } from '@angular/core';
import type {
  FolieShopStockCountLineView,
  FolieShopStockCountView,
} from '@lfd/backoffice-contracts';
import { vi } from 'vitest';

import type { BinChoice } from '../../data/stock-places';
import type { QueuedReading } from '../../scan/data/scan-reading';
import { CountDesk } from '../data/count-desk';

const ARTICLE = {
  productId: 'prd_1',
  productName: { fr: 'T-shirt' },
  sizeCode: 'M',
  colourName: { fr: 'Noir' },
};

export function countLine(
  sku: string,
  bin: 'a' | 'g',
  expected: number,
  counted: number | null,
  toRecount = false,
): FolieShopStockCountLineView {
  return {
    binId: `bin_${bin}`,
    binCode: bin === 'a' ? 'A-03-2' : 'GENERAL',
    sku,
    expected,
    counted,
    gap: counted === null ? null : counted - expected,
    toRecount,
    recountReason: toRecount ? 'moved_between_readings' : null,
    article: ARTICLE,
  };
}

/** Un article complet, un à compter, un en écart, un dont le stock a bougé, et un code inconnu. */
export const COUNT: FolieShopStockCountView = {
  id: 'cnt_1',
  reference: 'INV-2020-7',
  location: { id: 'loc_w', name: 'Entrepôt de Lyon', kind: 'warehouse' },
  scope: { kind: 'all' },
  status: 'counting',
  openedAt: '2020-03-01T09:00:00.000Z',
  finishedAt: null,
  validatedAt: null,
  cancelledAt: null,
  sendBackReason: null,
  lines: [
    countLine('FS-B', 'g', 4, null),
    countLine('FS-A', 'a', 2, 2),
    countLine('FS-C', 'a', 5, 3),
    countLine('FS-D', 'a', 1, 1, true),
  ],
  setAside: [{ entryId: 's9', binId: 'bin_g', code: '999' }],
  participants: [{ staffUserId: 'u1', role: 'opened' }],
  approvedBy: null,
  releasedHolders: [],
};

/** Plus rien à recompter ni à écarter ; FS-B n'est pas compté. */
export const FINISHABLE: FolieShopStockCountView = {
  ...COUNT,
  lines: COUNT.lines.filter(({ toRecount }) => !toRecount),
  setAside: [],
};

export function queued(code: string, binId = 'bin_a', scanId = `scan_${code}`): QueuedReading {
  return {
    scanId,
    sessionId: 'count:cnt_1',
    userId: 'u1',
    userName: 'Ana Petit',
    code,
    readAt: '2020-03-01T09:00:00.000Z',
    context: { binId },
    position: 1,
  };
}

/** L'inventaire vu d'une carte : ce qui attend, ce qui retient, et la relecture demandée. */
export function countDeskDouble(count: FolieShopStockCountView = COUNT) {
  const desk = {
    count: signal<FolieShopStockCountView | null>(count),
    waiting: signal<readonly QueuedReading[]>([]),
    holdsBack: signal<string | null>(null),
    stale: signal(false),
    verdict: signal(null),
    refresh: vi.fn(async () => undefined),
    scan: vi.fn(async (_code: string, _bin: BinChoice): Promise<void> => undefined),
    say: vi.fn(),
  };
  return { desk, provider: { provide: CountDesk, useValue: desk } };
}
