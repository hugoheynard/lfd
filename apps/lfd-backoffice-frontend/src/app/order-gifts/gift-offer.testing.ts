import type { GiftOfferView } from '@lfd/backoffice-contracts';

/** Une offre pour les specs : son état vient du serveur, aucune date n'est comparée à l'horloge. */
export function giftOffer(patch: Partial<GiftOfferView> = {}): GiftOfferView {
  return {
    id: 'offer-1',
    itemSku: 'CIDRE-02',
    itemName: 'Cidre brut offert',
    rule: 'per_item',
    orderLimit: 500,
    maxGifts: null,
    audience: 'public',
    operationKey: 'noel-2026',
    startsAt: '2026-12-26T05:30:12.000Z',
    endsAt: null,
    pausedAt: null,
    archivedAt: null,
    state: 'open',
    tally: {
      engagedOrders: 137,
      paidOrders: 120,
      remainingOrders: 363,
      engagedGifts: 312,
      remainingGifts: null,
    },
    createdBy: 'staff-1',
    createdAt: '2026-12-25T09:00:00.000Z',
    ...patch,
  };
}

/** Le compte d'une offre que personne n'a encore reçue. */
export const NOTHING_GIVEN: GiftOfferView['tally'] = {
  engagedOrders: 0,
  paidOrders: 0,
  remainingOrders: 500,
  engagedGifts: 0,
  remainingGifts: null,
};
