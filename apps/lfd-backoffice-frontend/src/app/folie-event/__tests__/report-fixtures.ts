import type {
  FolieEventInvoiceRefusalView,
  FolieEventReportTally,
  FolieEventReportView,
} from '@lfd/backoffice-contracts';

/** Les données de test du bilan et des factures à reprendre. */

export function tally(change: Partial<FolieEventReportTally> = {}): FolieEventReportTally {
  return { issued: 0, standing: 0, used: 0, cancelled: 0, valueCents: 0, ...change };
}

/** Deux taux, un remboursement décidé (15 €) dont 5 € sont partis. */
export function report(change: Partial<FolieEventReportView> = {}): FolieEventReportView {
  return {
    tickets: {
      sold: tally({ issued: 10, standing: 9, used: 6, cancelled: 1, valueCents: 13500 }),
      offered: tally({ issued: 2, standing: 2, used: 1, valueCents: 3000 }),
      free: tally({ issued: 4, standing: 4, used: 3 }),
      reissued: 0,
      resold: { count: 0, soldCents: 0, dueCents: 0 },
      refunded: 1,
    },
    presence: { ticketEntries: 10, walkIns: 5, exits: 7, attended: 15 },
    revenue: {
      byRate: [
        { vatRatePercent: 5.5, collectedCents: 12000, refundDecidedCents: 1500, netCents: 10500 },
        { vatRatePercent: null, collectedCents: 3000, refundDecidedCents: 0, netCents: 3000 },
      ],
      paidPurchases: 5,
      collectedCents: 15000,
      unticketedCents: 0,
      refundDecidedCents: 1500,
      refundedCents: 500,
      toRefundCents: 1000,
      netCents: 14500,
      refundedByHand: { purchases: 0, collectedCents: 0 },
    },
    ...change,
  };
}

/** Un événement où rien n'a été vendu ni donné, et où personne n'est venu. */
export function emptyReport(): FolieEventReportView {
  return {
    tickets: {
      sold: tally(),
      offered: tally(),
      free: tally(),
      reissued: 0,
      refunded: 0,
      resold: { count: 0, soldCents: 0, dueCents: 0 },
    },
    presence: { ticketEntries: 0, walkIns: 0, exits: 0, attended: 0 },
    revenue: {
      byRate: [],
      paidPurchases: 0,
      collectedCents: 0,
      unticketedCents: 0,
      refundDecidedCents: 0,
      refundedCents: 0,
      toRefundCents: 0,
      netCents: 0,
      refundedByHand: { purchases: 0, collectedCents: 0 },
    },
  };
}

export function invoiceRefusal(
  purchaseId: string,
  change: Partial<FolieEventInvoiceRefusalView> = {},
): FolieEventInvoiceRefusalView {
  return {
    purchaseId,
    buyerName: `Acheteur ${purchaseId}`,
    totalCents: 3000,
    paidAt: '2030-01-05T10:00:00.000Z',
    reasons: ['La société n’a pas d’IBAN.'],
    attempts: 1,
    refusedAt: '2030-01-05T10:01:00.000Z',
    ...change,
  };
}
