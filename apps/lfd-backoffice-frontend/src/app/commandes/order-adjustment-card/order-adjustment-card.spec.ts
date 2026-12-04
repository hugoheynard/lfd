import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  AdminAdjustmentApproval,
  AdminOrderAdjustments,
  AdminSupplementAdjustment,
} from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { OrderAdjustmentCard } from './order-adjustment-card';

function mount(adjustments: AdminOrderAdjustments | null): HTMLElement {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(OrderAdjustmentCard);
  fixture.componentRef.setInput('adjustments', adjustments);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const squash = (text: string | null | undefined): string =>
  (text ?? '').replace(/\s+/gu, ' ').trim();

// Des instants à midi UTC : le jour ne bascule dans aucun fuseau d'Europe.
const APPROVAL: AdminAdjustmentApproval = {
  proposedByName: 'Léa',
  proposedAt: '2026-11-30T11:00:00.000Z',
  approvedByName: 'Hugo',
  approvedAt: '2026-11-30T12:00:00.000Z',
};

function substitution(over: Partial<AdminSupplementAdjustment> = {}): AdminSupplementAdjustment {
  return {
    role: 'supplement',
    origin: { orderId: 'ord_48', orderNumber: 'ORD-48', receivedOn: '2026-11-28' },
    gesture: 'substitution',
    recordedAt: '2026-11-30T12:00:00.000Z',
    pairs: [
      {
        replaced: { sku: 'CRO', productName: 'Croissant', quantity: 10, saleUnit: 'piece' },
        replacement: {
          sku: 'PAC',
          productName: 'Pain au chocolat',
          quantity: 10,
          saleUnit: 'piece',
        },
      },
    ],
    pricing: 'as_ordered',
    ceilingCents: 1240,
    reason: 'Article remplacé non saisi — rupture',
    approval: APPROVAL,
    ...over,
  };
}

describe('OrderAdjustmentCard — le rattrapage d’une commande', () => {
  it('ne dit rien sans rattrapage', () => {
    expect(mount(null).querySelector('[data-adjustment-card]')).toBeNull();
  });

  it('un complément mène à son origine et dit le geste, les paires, le prix, la remise, le motif', () => {
    const el = mount(substitution());
    expect(squash(el.querySelector('[data-adjustment-origin]')?.textContent)).toBe(
      'Complément de la commande ORD-48',
    );
    expect(el.querySelector('[data-adjustment-origin-link]')?.getAttribute('href')).toBe(
      '/commandes/ord_48',
    );
    expect(squash(el.textContent)).toContain('Un article remplacé');
    expect(squash(el.querySelector('[data-adjustment-pairs]')?.textContent)).toBe(
      '10 × Croissant → 10 × Pain au chocolat',
    );
    expect(squash(el.querySelector('[data-adjustment-pricing]')?.textContent)).toBe(
      'Au prix de l’article d’origine',
    );
    expect(squash(el.querySelector('[data-adjustment-ceiling]')?.textContent)).toMatch(
      /^12,40\s€ HT$/u,
    );
    expect(squash(el.querySelector('[data-adjustment-reason]')?.textContent)).toBe(
      'Article remplacé non saisi — rupture',
    );
    expect(squash(el.querySelector('[data-adjustment-approval]')?.textContent)).toMatch(
      /^Proposé par Léa le 30\/11\/2026 à \d\d:00, validé par Hugo le 30\/11\/2026 à \d\d:00$/u,
    );
  });

  it('des articles en plus n’ont ni paires, ni prix, ni remise', () => {
    const { pairs: _pairs, pricing: _pricing, ceilingCents: _ceiling, ...rest } = substitution();
    const el = mount({ ...rest, gesture: 'supplement' });
    expect(squash(el.textContent)).toContain('Des articles en plus');
    expect(el.querySelector('[data-adjustment-pairs]')).toBeNull();
    expect(el.querySelector('[data-adjustment-pricing]')).toBeNull();
    expect(el.querySelector('[data-adjustment-ceiling]')).toBeNull();
  });

  it('un remplacement d’avant le choix du prix se dit « Plafonné », et une remise nulle se tait', () => {
    const el = mount(substitution({ pricing: 'legacy_ceiling', ceilingCents: 0 }));
    expect(squash(el.querySelector('[data-adjustment-pricing]')?.textContent)).toBe(
      'Plafonné (avant le choix du prix)',
    );
    expect(el.querySelector('[data-adjustment-ceiling]')).toBeNull();
  });

  it('sans proposition retrouvée, ni auteur ni validateur inventés', () => {
    expect(
      mount(substitution({ approval: null })).querySelector('[data-adjustment-approval]'),
    ).toBeNull();
  });

  it('un nom absent se tait', () => {
    const el = mount(
      substitution({ approval: { ...APPROVAL, proposedByName: null, approvedByName: null } }),
    );
    expect(squash(el.querySelector('[data-adjustment-approval]')?.textContent)).toMatch(
      /^Proposé le 30\/11\/2026 à \d\d:00, validé le 30\/11\/2026 à \d\d:00$/u,
    );
  });

  it('une origine liste ses compléments et ses corrections, en vigueur ou remplacées', () => {
    const el = mount({
      role: 'origin',
      supplements: [
        {
          orderId: 'ord_101',
          orderNumber: 'ORD-101',
          gesture: 'supplement',
          recordedAt: '2026-11-30T12:00:00.000Z',
        },
      ],
      corrections: [
        {
          recordedAt: '2026-11-29T12:00:00.000Z',
          reason: 'Erreur de saisie — 2 en trop',
          current: false,
          supplementOrderId: null,
          approval: null,
        },
        {
          recordedAt: '2026-11-30T12:00:00.000Z',
          reason: 'Article remplacé non saisi',
          current: true,
          supplementOrderId: 'ord_102',
          approval: APPROVAL,
        },
      ],
    });
    expect(squash(el.textContent)).toContain('Rattrapages sur cette commande');
    const supplements = el.querySelector('[data-adjustment-supplements]');
    expect(supplements?.querySelector('a')?.getAttribute('href')).toBe('/commandes/ord_101');
    expect(squash(supplements?.textContent)).toMatch(
      /^ORD-101 — Des articles en plus, le 30\/11\/2026 à \d\d:00$/u,
    );
    const corrections = [...el.querySelectorAll('[data-adjustment-correction]')];
    expect(corrections).toHaveLength(2);
    expect(squash(corrections[0]?.textContent)).toContain('Remplacée');
    expect(corrections[0]?.querySelector('[data-adjustment-correction-supplement]')).toBeNull();
    expect(corrections[0]?.querySelector('[data-adjustment-approval]')).toBeNull();
    expect(squash(corrections[1]?.textContent)).toContain('En vigueur');
    expect(
      corrections[1]
        ?.querySelector('[data-adjustment-correction-supplement]')
        ?.getAttribute('href'),
    ).toBe('/commandes/ord_102');
    expect(
      squash(corrections[1]?.querySelector('[data-adjustment-approval]')?.textContent),
    ).toContain('Proposé par Léa');
  });

  it('une origine sans correction ne montre pas la section', () => {
    const el = mount({ role: 'origin', supplements: [], corrections: [] });
    expect(el.querySelector('[data-adjustment-corrections]')).toBeNull();
    expect(el.querySelector('[data-adjustment-supplements]')).toBeNull();
  });
});
