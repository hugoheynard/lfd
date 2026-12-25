import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ShopItemView } from '@lfd/contracts';
import { FoldPanelHostService } from 'fold-ng';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ClientCart } from '../../cart/client-cart.service';
import { OrderContextStore, type ServiceChoice } from '../../order-context.store';
import { OrderDoors } from '../../shop/order-doors';
import { ServicePoints } from '../../shop/pickup-points.store';
import { PublicSlots } from '../../shop/public-slots.gateway';
import { PieceRequest } from '../../shop/piece-request.service';
import { TEST_ITEMS } from '../../shop/shop-catalogue.fixture';
import { CIDER, provideGifts } from '../../shop/shop-gifts.fixture';
import { ShopPriceBasis } from '../../shop/shop-price-basis.service';
import { GaletteBooking } from './galette-booking';

const [FIRST, SECOND] = TEST_ITEMS as readonly [ShopItemView, ShopItemView];
const SIZES: readonly ShopItemView[] = [
  {
    ...FIRST,
    image: null,
    thumbnail: null,
    sku: 'GAL-4',
    name: 'Galette des rois 4 personnes',
    unitPriceTtcCents: 2400,
  },
  {
    ...SECOND,
    image: {
      url: 'https://media.example.test/six.jpg',
      alt: '',
      width: 800,
      height: 600,
      focal: null,
    },
    sku: 'GAL-6',
    name: 'Galette des rois 6 personnes',
    unitPriceTtcCents: 3400,
  },
];
/** Le panier et la commande, partagés avec la carte : c'est tout le sujet. */
const quantities = signal<Readonly<Record<string, number>>>({});
const choice = signal<ServiceChoice | null>(null);
const quantityOf = (sku: string): number => quantities()[sku] ?? 0;
const bump = (sku: string, by: number): void => {
  quantities.update((held) => ({ ...held, [sku]: Math.max((held[sku] ?? 0) + by, 0) }));
};
const cart = {
  quantityOf,
  add: (sku: string) => {
    bump(sku, 1);
    return 'applied';
  },
  remove: (sku: string) => {
    bump(sku, -1);
  },
};
const resume = vi.fn(() => Promise.resolve(false));

async function mount(open = true): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    imports: [GaletteBooking],
    providers: [
      { provide: ClientCart, useValue: cart },
      {
        provide: ServicePoints,
        useValue: { pickups: signal([]), days: signal([]), lastDay: signal(null) },
      },
      { provide: OrderDoors, useValue: { resume } },
      { provide: OrderContextStore, useValue: { choice, draft: signal(null) } },
      { provide: PublicSlots, useValue: { forDay: () => Promise.resolve([]) } },
      { provide: PieceRequest, useValue: { open: vi.fn() } },
      { provide: FoldPanelHostService, useValue: {} },
      { provide: ShopPriceBasis, useValue: { showsTtc: signal(true) } },
      provideGifts([{ ...CIDER, skus: ['GAL-4', 'GAL-6'] }]).provider,
    ],
  });
  const fixture = TestBed.createComponent(GaletteBooking);
  fixture.componentRef.setInput('items', SIZES);
  fixture.componentRef.setInput('open', open);
  fixture.componentRef.setInput('pickupFrom', '2026-12-26');
  fixture.componentRef.setInput('pickupUntil', null);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

async function settled(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve));
}

beforeEach(() => {
  quantities.set({});
  choice.set(null);
  resume.mockClear();
});

afterEach(() => {
  TestBed.resetTestingModule();
});

describe('GaletteBooking', () => {
  it('un compteur par taille, chacun sur sa ligne du panier', async () => {
    const root = await mount();
    const sizes = [...root.querySelectorAll('.size')];
    expect(sizes[0]?.textContent).toContain('4 personnes');
    expect(sizes[0]?.textContent).toContain('24,00');
    root
      .querySelector<HTMLButtonElement>('[aria-label="6 personnes : Une galette de plus"]')
      ?.click();
    await settled();
    expect([quantityOf('GAL-4'), quantityOf('GAL-6')]).toEqual([0, 1]);

    bump('GAL-4', 3);
    await settled();
    expect(sizes[0]?.querySelector('app-quantity-rail')?.textContent).toContain('3');
  });

  it('la photo de la première galette qui en a une', async () => {
    const src = (await mount()).querySelector('.photo')?.getAttribute('src');
    expect(src).toContain('six.jpg');
  });

  it('le récapitulatif dit toutes les galettes du panier, et un cidre par galette', async () => {
    quantities.set({ 'GAL-4': 2, 'GAL-6': 1 });
    const summary = (await mount()).querySelector('.summary')?.textContent;
    expect(summary).toContain('2 × Galette des rois 4 personnes');
    expect(summary).toContain('1 × Galette des rois 6 personnes');
    expect(summary).toContain('3 × Cidre');
  });

  it('« Continuer » attend une galette, puis demande ce qui manque au retrait', async () => {
    const root = await mount();
    const go = root.querySelector<HTMLButtonElement>('[data-test="booking-continue"]');
    expect(go?.disabled).toBe(true);
    bump('GAL-6', 1);
    await settled();
    go?.click();
    await settled();
    expect(resume).toHaveBeenCalledOnce();
  });

  it('avant l’ouverture, se lit sans compteur ni « Continuer »', async () => {
    quantities.set({ 'GAL-4': 1 });
    const root = await mount(false);
    expect(root.querySelector('app-quantity-rail')).toBeNull();
    expect(root.querySelector<HTMLButtonElement>('[data-test="booking-continue"]')?.disabled).toBe(
      true,
    );
  });
});
