import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { CartGift, type CartGiftLine } from '../cart-gift.service';
import { ClientCart } from '../client-cart.service';
import type { QuoteStatus } from '../shop-quote.service';
import { GiftExhaustedCallout } from './gift-exhausted-callout';

function render(over: {
  readonly ranOut?: boolean;
  readonly pricing?: QuoteStatus;
  readonly left?: CartGiftLine | null;
}): HTMLElement {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [GiftExhaustedCallout],
    providers: [
      {
        provide: ClientCart,
        useValue: { isEmpty: signal(false), pricing: signal(over.pricing ?? 'ready') },
      },
      {
        provide: CartGift,
        useValue: { ranOut: signal(over.ranOut ?? true), line: signal(over.left ?? null) },
      },
    ],
  });
  const fixture = TestBed.createComponent(GiftExhaustedCallout);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('GiftExhaustedCallout', () => {
  it('annonce l’épuisement aux lecteurs d’écran, et le geste qui reste', () => {
    const callout = render({}).querySelector('[data-gift-exhausted]');
    expect(callout?.getAttribute('role')).toBe('alert');
    expect(callout?.textContent).toContain('vient de s’épuiser');
    expect(callout?.textContent).toContain('validez à nouveau');
    // Le second geste est le bouton de règlement : aucun autre ici.
    expect(callout?.querySelector('button')).toBeNull();
  });

  it('s’il en reste moins, dit ce que la commande comprend', () => {
    const left = { name: 'Cidre', quantity: 1, image: null, offerId: 'gift_cidre' };
    expect(render({ left }).textContent).toContain('a changé : 1 × Cidre');
  });

  it('se tait tant que le devis se relit, et sans refus', () => {
    expect(render({ pricing: 'loading' }).textContent?.trim()).toBe('');
    expect(render({ ranOut: false }).textContent?.trim()).toBe('');
  });

  it('se dit aussi quand le devis relu échoue', () => {
    expect(render({ pricing: 'failed' }).textContent).toContain('vient de s’épuiser');
  });
});
