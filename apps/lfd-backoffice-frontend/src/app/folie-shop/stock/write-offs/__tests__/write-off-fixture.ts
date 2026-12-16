import type { FolieShopWriteOffView } from '@lfd/backoffice-contracts';

export const WRITE_OFF: FolieShopWriteOffView = {
  id: 'wof_1',
  reference: 'PER-2020-3',
  location: { id: 'loc_w', name: 'Entrepôt de Lyon', kind: 'warehouse' },
  reason: 'damaged',
  note: 'Dégât des eaux.',
  status: 'pending_approval',
  lines: [{ binId: 'bin_a', binCode: 'A-03-2', sku: 'FS-C', quantity: 3, article: null }],
  declaredBy: 'u2',
  declaredAt: '2020-03-01T09:00:00.000Z',
  postedAt: null,
  approvedBy: null,
  rejectedAt: null,
  rejectedBy: null,
  rejectionReason: null,
};
