import type {
  FolieEventCompanyTotalView,
  FolieEventDashboardView,
  FolieEventSalesView,
  FolieEventWeekSessionView,
} from '@lfd/backoffice-contracts';

/** Les dates sont le sujet : « aujourd'hui » vient du serveur, jamais de l'horloge. */
export function weekSession(
  change: Partial<FolieEventWeekSessionView> = {},
): FolieEventWeekSessionView {
  return {
    sessionId: 's_1',
    eventId: 'ev_1',
    title: 'Fondance',
    posterUrl: 'https://media.test/fondance.jpg',
    status: 'published',
    day: '2027-01-05',
    startsAt: '2027-01-05T18:30:00.000Z',
    endsAt: '2027-01-05T22:30:00.000Z',
    venueName: 'La Folie Douce Les Arcs',
    spaces: ['Folie Ground'],
    clashes: false,
    spaceFit: 'fits',
    featured: false,
    soldOut: false,
    sellsAfterStart: false,
    capacity: 120,
    taken: 30,
    ...change,
  };
}

export function sales(all: number, collectedCents: number): FolieEventSalesView {
  return { tickets: { paid: all, offered: 0, free: 0, all }, collectedCents };
}

export function dashboard(change: Partial<FolieEventDashboardView> = {}): FolieEventDashboardView {
  return {
    weekStartsOn: '2027-01-04',
    today: '2027-01-06',
    sessions: [weekSession()],
    filling: { taken: 30, capacity: 120 },
    sales: { current: sales(56, 90_000), previous: sales(50, 120_000), sameHour: true },
    ...change,
  };
}

export function companyTotal(
  change: Partial<FolieEventCompanyTotalView> = {},
): FolieEventCompanyTotalView {
  return {
    legalEntityId: 'le_1',
    paidPurchases: 12,
    collectedCents: 500_000,
    refundedCents: 20_000,
    toRefundCents: 0,
    netCents: 480_000,
    refundedByHand: { purchases: 0, collectedCents: 0 },
    ...change,
  };
}
