import { signal, type WritableSignal } from '@angular/core';
import type { ShopGiftsView, ShopGiftView } from '@lfd/shop-contracts';

import { ShopGifts } from './shop-gifts.store';

/** L'offre de test : un cidre par bûche ou par croissant, les articles de l'opération de test. */
export const CIDER: ShopGiftView = {
  offerId: 'gift_cidre',
  item: {
    sku: 'CID-001',
    name: { fr: 'Cidre', en: 'Cider' },
    image: { url: 'https://media.example.test/cidre.jpg', alt: 'cidre.jpg', focal: null },
  },
  rule: 'per_item',
  orderLimit: 500,
  skus: ['PAT-NOE', 'VIE-001'],
};

/** Les offres doublées : posées à la main, et leurs relectures comptées. */
export interface GiftsDouble {
  readonly offers: WritableSignal<ShopGiftsView>;
  refreshed: number;
}

export function provideGifts(offers: ShopGiftsView = []) {
  const double: GiftsDouble = { offers: signal(offers), refreshed: 0 };
  const store: Pick<ShopGifts, 'offers' | 'loaded' | 'offerFor' | 'hydrate' | 'refresh'> = {
    offers: double.offers,
    loaded: signal(true),
    offerFor: (skus) =>
      double.offers().find((offer) => offer.skus.some((sku) => skus.includes(sku))) ?? null,
    hydrate: () => Promise.resolve(),
    refresh: () => {
      double.refreshed += 1;
      return Promise.resolve();
    },
  };
  return { double, provider: { provide: ShopGifts, useValue: store } };
}
