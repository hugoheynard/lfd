import { TestBed } from '@angular/core/testing';
import { OrderDetail, type OrderSupplementOf } from '@lfd/b2b-ui/order';
import type { AdminOrderView } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { adminOrder } from '../__tests__/admin-order-fixture';

/**
 * **La fiche d'un complément** : `lfd-order-detail` tel que la vue le monte
 * côté staff (`[supplementOf]`). Né livré avec sa commande d'origine, il n'a
 * ni fournil ni tournée, ni heure de retrait, ni acheminement propre.
 */
function mount(order: AdminOrderView, supplementOf: OrderSupplementOf | null): HTMLElement {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(OrderDetail);
  fixture.componentRef.setInput('order', order);
  fixture.componentRef.setInput('audience', 'staff');
  fixture.componentRef.setInput('framed', true);
  fixture.componentRef.setInput('showHead', false);
  fixture.componentRef.setInput('supplementOf', supplementOf);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const squash = (text: string | null | undefined): string =>
  (text ?? '').replace(/\s+/gu, ' ').trim();

const handedOver = adminOrder({ handedOverAt: '2026-11-28T00:00:00.000Z' });
const SUPPLEMENT: OrderSupplementOf = {
  originNumber: 'ORD-48',
  recordedAt: '2026-11-30T12:00:00.000Z',
};

const nodeLabels = (el: HTMLElement): string[] =>
  [...el.querySelectorAll('.od-node')].map((node) => squash(node.textContent));

describe('La fiche d’un complément', () => {
  it('l’avancement se réduit à « Ajoutée après coup », livrée avec l’origine', () => {
    const el = mount(handedOver, SUPPLEMENT);
    const labels = nodeLabels(el);
    expect(labels.length).toBeGreaterThan(0);
    expect(new Set(labels)).toEqual(new Set([labels[0]]));
    expect(labels[0]).toMatch(/^Ajoutée après coup le 30 nov\., \d\d:00$/u);
    expect(squash(el.querySelector('.od-node-detail')?.textContent)).toBe(
      'livrée avec la commande ORD-48',
    );
  });

  it('le retrait dit le jour, sans heure', () => {
    const done = squash(
      mount(handedOver, SUPPLEMENT).querySelector('.od-handover-done')?.textContent,
    );
    expect(done).toMatch(/^Retirée le 2[78] novembre 2026$/u);
  });

  it('l’acheminement dit « Avec la commande ORD-48 »', () => {
    expect(squash(mount(handedOver, SUPPLEMENT).querySelector('.od-method')?.textContent)).toBe(
      'Avec la commande ORD-48',
    );
  });

  it('une commande ordinaire garde ses étapes, l’heure du retrait et son acheminement', () => {
    const el = mount(handedOver, null);
    expect(nodeLabels(el).some((label) => label.startsWith('Ajoutée après coup'))).toBe(false);
    expect(new Set(nodeLabels(el)).size).toBeGreaterThan(1);
    expect(squash(el.querySelector('.od-handover-done')?.textContent)).toMatch(/, \d\d:\d\d$/u);
    expect(squash(el.querySelector('.od-method')?.textContent)).toContain('Retrait');
  });
});

describe('lfd-order-detail — la carte « Acheminement »', () => {
  it('écrit l’heure convenue sous le mode, et rien sans heure', () => {
    TestBed.resetTestingModule();
    const fixture = TestBed.createComponent(OrderDetail);
    fixture.componentRef.setInput('order', adminOrder());
    fixture.componentRef.setInput('framed', true);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-fulfillment-time]')).toBeNull();

    fixture.componentRef.setInput('fulfillmentTime', 'à 18 h 30 précises');
    fixture.detectChanges();
    expect(squash(el.querySelector('[data-fulfillment-time]')?.textContent)).toBe(
      'à 18 h 30 précises',
    );
  });
});
