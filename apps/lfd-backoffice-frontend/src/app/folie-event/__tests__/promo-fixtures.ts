import type { FolieEventPromoCodeView } from '@lfd/backoffice-contracts';

/** Un code promo en service, −20 % sur le tarif `tt_1000`. */
export function promoCode(change: Partial<FolieEventPromoCodeView> = {}): FolieEventPromoCodeView {
  return {
    id: 'pc_1',
    code: 'NOEL25',
    percentOff: 20,
    amountOffCents: null,
    ticketTypeIds: ['tt_1000'],
    maxUses: 50,
    validFrom: null,
    validUntil: null,
    used: 12,
    overused: 0,
    createdAt: '2030-01-01T10:00:00.000Z',
    archivedAt: null,
    ...change,
  };
}
