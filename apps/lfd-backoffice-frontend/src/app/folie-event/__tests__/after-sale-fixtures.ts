import type {
  FolieEventCancellationPreviewView,
  FolieEventTicketTypeView,
} from '@lfd/backoffice-contracts';

/** Les données de test des gestes d'après la vente : annuler une soirée payante, reporter. */

export function cancellationPreview(
  change: Partial<FolieEventCancellationPreviewView> = {},
): FolieEventCancellationPreviewView {
  return {
    purchases: 0,
    amountCents: 0,
    tickets: 0,
    usedTickets: 0,
    freeTickets: 0,
    unfulfilledPurchases: 0,
    ...change,
  };
}

export function ticketType(
  priceCents: number,
  change: Partial<FolieEventTicketTypeView> = {},
): FolieEventTicketTypeView {
  return {
    id: `tt_${String(priceCents)}`,
    name: { fr: 'Entrée' },
    priceCents,
    quota: null,
    maxPerOrder: 6,
    salesOpenAt: null,
    salesCloseAt: null,
    vatRatePercent: null,
    resolvedVatRatePercent: null,
    floorCents: null,
    ceilingCents: null,
    hidden: false,
    steps: [],
    ...change,
  };
}
