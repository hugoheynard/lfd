import type {
  FolieShopStockCountValueView,
  FolieShopWriteOffValueView,
} from '@lfd/backoffice-contracts';

import { WRITE_OFF } from '../../write-offs/__tests__/write-off-fixture';

/** Deux écarts : un chiffré, un sur un article jamais valorisé. */
export const COUNT_VALUE: FolieShopStockCountValueView = {
  id: 'cnt_1',
  reference: 'INV-2020-7',
  location: { id: 'loc_w', name: 'Entrepôt de Lyon', kind: 'warehouse' },
  status: 'pending_approval',
  finishedAt: '2020-03-01T10:00:00.000Z',
  gaps: [
    {
      binId: 'bin_a',
      binCode: 'A-03-2',
      sku: 'FS-C',
      delta: -2,
      valueMillicents: '-2400000',
      unvalued: false,
      article: null,
    },
    {
      binId: 'bin_g',
      binCode: 'GENERAL',
      sku: 'FS-Z',
      delta: 1,
      valueMillicents: '0',
      unvalued: true,
      article: null,
    },
  ],
  absoluteMillicents: '2400000',
};

export const WRITE_OFF_VALUE: FolieShopWriteOffValueView = {
  ...WRITE_OFF,
  lines: WRITE_OFF.lines.map((line) => ({ ...line, valueMillicents: '3600000' })),
  totalMillicents: '3600000',
};
