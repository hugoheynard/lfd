import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { CartGiftLine } from './cart-gift-line';

describe('CartGiftLine', () => {
  it('sans image, un pictogramme muet, et les mêmes mots', () => {
    const fixture = TestBed.createComponent(CartGiftLine);
    fixture.componentRef.setInput('gift', {
      name: 'Cidre',
      quantity: 3,
      image: null,
      offerId: 'gift_cidre',
    });
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('img')).toBeNull();
    expect(host.querySelector('fold-icon')).not.toBeNull();
    expect(host.textContent).toContain('Cidre');
    expect(host.textContent).toContain('× 3');
    expect(host.textContent).toContain('Offert');
  });
});
