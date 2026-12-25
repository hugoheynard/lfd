import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ShopItemView } from '@lfd/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ClientCart } from '../../cart/client-cart.service';
import { PieceRequest } from '../../shop/piece-request.service';
import { TEST_ITEMS } from '../../shop/shop-catalogue.fixture';
import { ShopPriceBasis } from '../../shop/shop-price-basis.service';
import { GaletteExtras } from './galette-extras';

const [FIRST] = TEST_ITEMS as readonly [ShopItemView];
const CIDER: ShopItemView = {
  ...FIRST,
  sku: 'CID-2',
  name: 'Cidre 75 cl',
  image: null,
  thumbnail: null,
  unitPriceTtcCents: 800,
};
const held = signal(0);

async function mount(open = true) {
  TestBed.configureTestingModule({
    imports: [GaletteExtras],
    providers: [
      {
        provide: ClientCart,
        useValue: {
          quantityOf: () => held(),
          add: () => {
            held.update((count) => count + 1);
          },
          remove: () => {
            held.update((count) => count - 1);
          },
        },
      },
      { provide: PieceRequest, useValue: { open: vi.fn() } },
      { provide: ShopPriceBasis, useValue: { showsTtc: signal(true) } },
    ],
  });
  const fixture = TestBed.createComponent(GaletteExtras);
  fixture.componentRef.setInput('items', [CIDER]);
  fixture.componentRef.setInput('open', open);
  await fixture.whenStable();
  return { fixture, root: fixture.nativeElement as HTMLElement };
}

beforeEach(() => {
  held.set(0);
});

afterEach(() => {
  TestBed.resetTestingModule();
});

describe('GaletteExtras', () => {
  it('le bouton ajoute au panier, puis laisse place à la quantité du panier', async () => {
    const { fixture, root } = await mount();
    expect(root.textContent).toContain('8,00');
    expect(root.querySelector('.photo')?.getAttribute('src')).toContain('cidre.svg');
    root.querySelector<HTMLButtonElement>('[data-test="extras-add"]')?.click();
    await fixture.whenStable();
    expect(held()).toBe(1);
    expect(root.querySelector('app-quantity-rail')?.textContent).toContain('1');
    expect(root.querySelector('[data-test="extras-add"]')).toBeNull();
  });

  it('avant l’ouverture, se lit sans bouton d’achat', async () => {
    const { root } = await mount(false);
    expect(root.querySelector('[data-test="extras-add"]')).toBeNull();
    expect(root.textContent).toContain('Cidre 75 cl');
  });
});
