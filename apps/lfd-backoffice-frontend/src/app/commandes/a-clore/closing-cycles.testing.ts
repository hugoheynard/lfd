import type {
  PointageClosureGroupView,
  PointageClosureView,
  PointageOrderView,
} from '@lfd/backoffice-contracts';

/** Des instants comparés entre eux seulement : la vue dit elle-même ce qui est passé. */
export const orderOf = (id: string, over: Partial<PointageOrderView> = {}): PointageOrderView => ({
  orderId: id,
  orderNumber: `ORD-${id}`,
  companyId: 'co_1',
  receivedOn: '2026-11-20',
  settledOn: '2026-11-20',
  totalCents: 1_000,
  gaps: [],
  heldForPointage: true,
  pointage: null,
  draftGestures: [],
  ...over,
});

export const VALIDATED = {
  pointage: { pointedAt: '2026-11-20T08:00:00.000Z', pointedByStaffId: 's1', note: '' },
  heldForPointage: false,
};

export const groupOf = (
  over: Partial<PointageClosureGroupView> = {},
): PointageClosureGroupView => ({
  payerCompanyId: 'co_1',
  payerName: 'Café des Arts',
  mandateReference: 'RUM-1',
  collectionMeans: 'sepa_debit',
  budgetCommitmentNumber: null,
  periodStartsAt: '2026-10-31T23:00:00.000Z',
  orderCount: 1,
  toPointCount: 1,
  totalTtcCents: 1_000,
  verdict: 'retained',
  orderBlockers: ['order_not_pointed'],
  payerBlockers: [],
  periodQuote: false,
  retainedUntil: null,
  resumedOn: null,
  retainedMessage: null,
  orders: [orderOf('o1')],
  ...over,
});

export const cycleOf = (over: Partial<PointageClosureView> = {}): PointageClosureView => ({
  closesAt: '2026-11-30T23:00:00.000Z',
  issuesAt: '2026-11-30T22:55:00.000Z',
  passed: false,
  modes: ['monthly'],
  orderCount: 1,
  toPointCount: 1,
  retainedCount: 1,
  groups: [groupOf()],
  ...over,
});
