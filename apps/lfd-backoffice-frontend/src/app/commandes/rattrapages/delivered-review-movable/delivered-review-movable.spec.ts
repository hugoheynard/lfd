import { TestBed } from '@angular/core/testing';
import type { DeliveredReviewMovableOrderView } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { DeliveredReviewMovable } from './delivered-review-movable';

/** L'encart des commandes de geste : ramener, laisser, ou la phrase du serveur sans bouton. */

const ORDER: DeliveredReviewMovableOrderView = {
  orderId: 'ord_788',
  orderNumber: 'ORD-788',
  totalHtCents: 2_380,
  totalCents: 2_511,
  gestures: [
    {
      sku: 'PAI-1',
      quantity: 50,
      mode: 'percent',
      value: 5_000,
      reasonCode: 'goodwill',
      reasonNote: '',
      chainUnitMillicents: 95_200,
      unitPriceMillicents: 47_600,
    },
  ],
  refusal: null,
};

function render(over: Partial<Record<'orders' | 'moved' | 'canEdit' | 'refusal', unknown>> = {}) {
  const fixture = TestBed.createComponent(DeliveredReviewMovable);
  const inputs = { orders: [ORDER], articles: [], moved: [], canEdit: true, ...over };
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  fixture.detectChanges();
  const brought: string[] = [];
  const left: string[] = [];
  fixture.componentInstance.bringBack.subscribe((order) => brought.push(order.orderId));
  fixture.componentInstance.leave.subscribe((orderId) => left.push(orderId));
  return { page: fixture.nativeElement as HTMLElement, brought, left };
}

describe('DeliveredReviewMovable', () => {
  it('offre de ramener, puis de laisser', () => {
    const before = render();
    expect(before.page.textContent).toContain('en geste commercial sur ORD-788');
    before.page.querySelector<HTMLButtonElement>('[data-review-bring-back]')?.click();
    expect(before.brought).toEqual(['ord_788']);

    const after = render({ moved: ['ord_788'] });
    expect(after.page.querySelector('[data-review-bring-back]')).toBeNull();
    after.page.querySelector<HTMLButtonElement>('[data-review-leave]')?.click();
    expect(after.left).toEqual(['ord_788']);
  });

  it('refusée par le serveur : sa phrase, sans bouton', () => {
    const message = 'ORD-788 ne peut pas être ramenée sur le bon de ORD-548 : elle est facturée.';
    const { page } = render({ orders: [{ ...ORDER, refusal: message }] });
    expect(page.querySelector('[data-review-movable-refusal]')?.textContent).toBe(message);
    expect(page.querySelector('button')).toBeNull();
  });

  it('refusée par l’aperçu une fois ramenée : la phrase, et de quoi la laisser', () => {
    const { page } = render({
      moved: ['ord_788'],
      refusal: { orderId: 'ord_788', message: 'Une proposition attend sur elle.' },
    });
    expect(page.querySelector('[data-review-movable-refusal]')?.textContent).toContain('attend');
    expect(page.querySelector('[data-review-leave]')).not.toBeNull();
  });

  it('sans le droit du geste : l’encart se lit, sans bouton', () => {
    const { page } = render({ canEdit: false });
    expect(page.textContent).toContain('ORD-788');
    expect(page.querySelector('button')).toBeNull();
  });
});
