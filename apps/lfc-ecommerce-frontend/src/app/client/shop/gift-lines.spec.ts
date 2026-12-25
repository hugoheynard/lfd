import { describe, expect, it } from 'vitest';

import { giftsIn, orderGiftsOf, quotedGiftsOf, withoutGifts } from './gift-lines';

describe('les lignes offertes', () => {
  const lines = [{ sku: 'GAL-001' }, { sku: 'CID-001', gift: true as const }];

  it('se séparent de ce que le client a demandé', () => {
    expect(withoutGifts(lines).map((line) => line.sku)).toEqual(['GAL-001']);
    expect(giftsIn(lines).map((line) => line.sku)).toEqual(['CID-001']);
  });

  const paid = { sku: 'CID-001', productName: 'Cidre', quantity: 2 };
  const marked = { ...paid, quantity: 3, gift: true as const };
  const apart = { sku: 'CID-001', productName: 'Cidre', quantity: 3 };

  it('le même article payé et offert : le cadeau ne se lit qu’une fois', () => {
    expect(orderGiftsOf({ lines: [paid, marked], gifts: [apart] })).toEqual([apart]);
    expect(quotedGiftsOf({ lines: [paid, marked], gifts: [apart] })).toEqual([apart]);
    expect(withoutGifts<typeof paid & { gift?: true }>([paid, marked])).toEqual([paid]);
  });

  it('sans `gifts`, la ligne marquée ; sans ligne marquée, `gifts` ; sans cadeau, rien', () => {
    expect(orderGiftsOf({ lines: [paid, marked] })).toEqual([marked]);
    expect(orderGiftsOf({ lines: [paid], gifts: [apart] })).toEqual([apart]);
    expect(orderGiftsOf({ lines: [paid] })).toEqual([]);
  });
});
