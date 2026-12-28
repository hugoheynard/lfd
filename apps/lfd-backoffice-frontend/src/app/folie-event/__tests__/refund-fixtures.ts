import type {
  FolieEventRefundDueView,
  FolieEventRefundPreviewTicketView,
  FolieEventRefundPreviewView,
  FolieEventRefundTrackingView,
  FolieEventRefundWishView,
} from '@lfd/backoffice-contracts';

/** Les données de test des remboursements. Aucun composant ne compare ces dates à l'horloge. */

export function refundTicket(
  id: string,
  change: Partial<FolieEventRefundPreviewTicketView> = {},
): FolieEventRefundPreviewTicketView {
  return {
    id,
    code: `CODE-${id}`,
    ticketTypeName: 'Entrée',
    startsAt: '2030-01-10T21:00:00.000Z',
    state: 'valid',
    priceCents: 1500,
    vatRatePercent: 5.5,
    block: null,
    pendingWish: false,
    ...change,
  };
}

export function refundPreview(
  change: Partial<FolieEventRefundPreviewView> = {},
): FolieEventRefundPreviewView {
  return {
    purchaseId: 'pu_1',
    state: 'paid',
    buyerName: 'Ada Lovelace',
    totalCents: 3000,
    cardAccount: 'lfc-stripe',
    refundable: true,
    rendersRemainder: false,
    tickets: [refundTicket('tk_2'), refundTicket('tk_1')],
    ...change,
  };
}

export function refundWish(
  id: string,
  change: Partial<FolieEventRefundWishView> = {},
): FolieEventRefundWishView {
  return {
    id,
    purchaseId: 'pu_1',
    buyerName: 'Ada Lovelace',
    ticketId: `tk_${id}`,
    ticketCode: `CODE-${id}`,
    ticketTypeName: 'Entrée',
    startsAt: '2030-01-10T21:00:00.000Z',
    priceCents: 1500,
    requestedAt: '2030-01-05T10:00:00.000Z',
    willLapse: null,
    ...change,
  };
}

export function refundDue(change: Partial<FolieEventRefundDueView> = {}): FolieEventRefundDueView {
  return {
    purchaseId: 'pu_1',
    name: 'Ada Lovelace',
    email: 'ada@test.fr',
    totalCents: 3000,
    cardAccount: 'lfc-stripe',
    state: 'paid',
    paidAt: '2030-01-02T10:00:00.000Z',
    reason: 'tickets_cancelled',
    cancelledTickets: 2,
    dueCents: 3000,
    overbooked: false,
    resaleListingId: null,
    ...change,
  };
}

export function refundTracking(
  change: Partial<FolieEventRefundTrackingView> = {},
): FolieEventRefundTrackingView {
  return {
    cancellation: {
      id: 'ca_1',
      decidedBy: 'st_1',
      decidedAt: '2030-01-06T10:00:00.000Z',
      announcedPurchases: 10,
      announcedCents: 30000,
    },
    treatedPurchases: 3,
    remainingPurchases: 7,
    decidedCents: 9000,
    refundedCents: 6000,
    lastProgressAt: '2030-01-06T10:05:00.000Z',
    setAside: [],
    ...change,
  };
}

/** Le texte lu, les espaces insécables des montants ramenés à des espaces. */
export function plain(element: Element | null | undefined): string {
  return (element?.textContent ?? '').replace(/\s+/gu, ' ').trim();
}
