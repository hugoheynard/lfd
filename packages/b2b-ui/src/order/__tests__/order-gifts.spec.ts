import type { CustomerOrderLineView, OrderGiftView } from '@lfd/contracts';

import {
  articleKeyOf,
  linesWithGiftsOf,
  mixedSkusOf,
  offeredShareLabel,
  orderGiftsOf,
  paidLinesOf,
} from '../order-gifts';

/** 2 cidres payés et 3 offerts : le même article, dans une seule commande. */
const PAID: CustomerOrderLineView = {
  sku: 'CID-001',
  productName: 'Cidre doux',
  unitPriceMillicents: 667_000,
  vatRate: 20,
  quantity: 2,
  saleUnit: 'piece',
  lineTotalCents: 1_334,
  pricing: null,
  allergens: null,
};
const MARKED: CustomerOrderLineView = {
  ...PAID,
  unitPriceMillicents: 0,
  quantity: 3,
  lineTotalCents: 0,
  gift: true,
};
const GIFT: OrderGiftView = {
  sku: 'CID-001',
  productName: 'Cidre doux',
  quantity: 3,
  vatRate: 20,
  allergens: null,
  unitValueMillicents: 667_000,
  unitValueTtcCents: null,
};

describe('le cadeau d’une commande, lu à part', () => {
  it('ne se lit qu’une fois quand le serveur le sert des deux façons', () => {
    const order = { lines: [PAID, MARKED], gifts: [GIFT] };
    expect(paidLinesOf(order.lines)).toEqual([PAID]);
    expect(orderGiftsOf(order)).toEqual([GIFT]);
    expect(linesWithGiftsOf(order)).toEqual([PAID, MARKED]);
  });

  it('se lit sur la ligne marquée d’un serveur sans `gifts`, et sur `gifts` seul ensuite', () => {
    expect(orderGiftsOf({ lines: [PAID, MARKED] })).toEqual([MARKED]);
    expect(linesWithGiftsOf({ lines: [PAID], gifts: [GIFT] })).toEqual([PAID, MARKED]);
  });

  it('une commande sans cadeau rend ses lignes, inchangées', () => {
    const lines = [PAID];
    expect(linesWithGiftsOf({ lines })).toEqual(lines);
    expect(orderGiftsOf({ lines })).toEqual([]);
  });

  it('les deux lignes d’un même article ont deux clés', () => {
    expect([PAID, MARKED].map(articleKeyOf)).toEqual(['CID-001', 'CID-001:gift']);
    expect([...mixedSkusOf([PAID, MARKED])]).toEqual(['CID-001']);
    expect(mixedSkusOf([MARKED, { ...PAID, sku: 'GAL-001' }]).size).toBe(0);
  });

  it('dit la part offerte après la quantité', () => {
    expect([0, 1, 3].map(offeredShareLabel)).toEqual([
      'dont aucun offert',
      'dont 1 offert',
      'dont 3 offerts',
    ]);
  });
});
