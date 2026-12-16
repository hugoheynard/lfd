import type {
  FolieShopCountCadenceView,
  FolieShopCycleCountLineView,
  FolieShopCycleCountListView,
} from '@lfd/backoffice-contracts';

import { TEE } from '../../value/__tests__/value-fixture';

export const CADENCE: FolieShopCountCadenceView = { aMonths: 1, bMonths: 3, cMonths: 12 };

export const NEVER: FolieShopCycleCountLineView = {
  sku: 'FS-A-M',
  itemClass: 'A',
  pieces: 12,
  lastCountedOn: null,
  dueOn: null,
  doubt: null,
  article: TEE,
};

export const DOUBTED: FolieShopCycleCountLineView = {
  ...NEVER,
  sku: 'FS-B-S',
  itemClass: 'C',
  lastCountedOn: '2025-01-10',
  dueOn: '2026-01-10',
  doubt: { binId: 'bin_a', binCode: 'A-03-2', raisedAt: '2025-03-10T09:00:00.000Z' },
};

export const TODAY_LIST: FolieShopCycleCountListView = {
  warehouse: { id: 'loc_w', name: 'Entrepôt de Lyon' },
  dueCount: 5,
  lines: [DOUBTED, NEVER],
};
