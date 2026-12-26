import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  AdminAdjustmentApproval,
  AdminAdjustmentTrailEntry,
  AdminOrderAdjustments,
  AdminSupplementAdjustment,
} from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { OrderAdjustmentCard } from './order-adjustment-card';

function mount(
  adjustments: AdminOrderAdjustments | null,
  trail: readonly AdminAdjustmentTrailEntry[] = [],
): HTMLElement {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(OrderAdjustmentCard);
  fixture.componentRef.setInput('adjustments', adjustments);
  fixture.componentRef.setInput('trail', trail);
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

  /** Régression : « Pain sandwich : 50 → 0 » pour des articles bien partis, en geste commercial. */
  it('des articles partis sous un geste commercial ne se disent pas manquants', () => {
    const article = {
      sku: 'SANDWICH',
      productName: 'Pain sandwich',
      saleUnit: 'piece',
      gestures: [{ orderId: 'ord_788', orderNumber: 'ORD-788', quantity: 20 }],
    } as const;
    const el = mount({
      role: 'origin',
      supplements: [],
      corrections: [
        {
          recordedAt: '2026-11-30T12:00:00.000Z',
          reason: 'Geste',
          current: true,
          supplementOrderId: null,
          approval: null,
          articles: [
            { ...article, ordered: 20, delivered: 0 },
            { ...article, sku: 'BURGER', productName: 'Pain burger', ordered: 80, delivered: 30 },
          ],
        },
      ],
    });
    const said = [...el.querySelectorAll('[data-correction-articles] li')].map((li) =>
      squash(li.textContent),
    );
    expect(said).toEqual([
      'Pain sandwich : 20 en geste commercial, voir ORD-788',
      'Pain burger : 80 → 50, dont 20 en geste commercial, voir ORD-788',
    ]);
  });

  it('les gestes du bon disent leur motif ; un complément repris se dit repris', () => {
    const article = {
      sku: 'SANDWICH',
      productName: 'Pain sandwich',
      saleUnit: 'piece',
      ordered: 50,
    } as const;
    const correction = {
      recordedAt: '2026-11-30T12:00:00.000Z',
      reason: 'Geste',
      supplementOrderId: null,
      approval: null,
    };
    const el = mount({
      role: 'origin',
      supplements: [],
      corrections: [
        {
          ...correction,
          current: false,
          articles: [
            {
              ...article,
              delivered: 44,
              gestures: [
                { orderId: 'ord_792', orderNumber: 'ORD-792', quantity: 6, movedToNote: true },
              ],
            },
          ],
        },
        {
          ...correction,
          current: true,
          articles: [
            {
              ...article,
              delivered: 50,
              noteGestures: [
                { quantity: 6, mode: 'percent', value: 5_000, reason: 'Autre — coins' },
              ],
            },
          ],
        },
      ],
    });
    expect(
      [...el.querySelectorAll('[data-correction-articles] li')].map((li) => squash(li.textContent)),
    ).toEqual([
      'Pain sandwich : 6 en geste commercial, sur ORD-792, depuis repris sur ce bon',
      'Pain sandwich : 50 livrés, dont 6 à −50 % (Autre — coins)',
    ]);
  });

  it('un geste ramené dit « Repris sur ORD-48 », avec le lien', () => {
    const { pairs: _pairs, pricing: _pricing, ceilingCents: _ceiling, ...rest } = substitution();
    const el = mount({ ...rest, gesture: 'gesture', movedToNote: true });
    expect(squash(el.querySelector('[data-adjustment-origin]')?.textContent)).toBe(
      'Repris sur ORD-48',
    );
    expect(el.querySelector('[data-adjustment-origin-link]')?.getAttribute('href')).toBe(
      '/commandes/ord_48',
    );
    expect(el.querySelector('[data-adjustment-moved]')).not.toBeNull();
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

  describe('le fil des rattrapages', () => {
    function entry(over: Partial<AdminAdjustmentTrailEntry> = {}): AdminAdjustmentTrailEntry {
      return {
        kind: 'delivered_correction',
        state: 'done',
        at: '2026-11-30T12:00:00.000Z',
        byName: 'Léa',
        reason: 'Autre — réalité',
        decidedByName: null,
        decidedAt: null,
        refusal: null,
        ...over,
      };
    }

    it('fait paraître la carte sur un fil seul, sans rattrapage fait', () => {
      const el = mount(null, [entry({ state: 'pending', kind: 'supplement' })]);
      expect(el.querySelector('[data-adjustment-card="origin"]')).not.toBeNull();
      expect(el.querySelector('[data-adjustment-corrections]')).toBeNull();
      expect(squash(el.querySelector('[data-trail-kind]')?.textContent)).toBe(
        'Des articles en plus',
      );
    });

    it('rend chaque entrée dans l’ordre servi : geste, état, qui, motif, décision, refus', () => {
      const el = mount({ role: 'origin', supplements: [], corrections: [] }, [
        entry({ kind: 'handover_recorded', reason: null, byName: null }),
        entry({
          kind: 'substitution',
          state: 'rejected',
          decidedByName: 'Hugo',
          decidedAt: '2026-12-01T12:00:00.000Z',
          refusal: 'Pas de rupture ce jour-là',
        }),
      ]);
      const items = [...el.querySelectorAll('[data-adjustment-trail-entry]')];
      expect(items).toHaveLength(2);
      expect(squash(items[0]?.querySelector('[data-trail-kind]')?.textContent)).toBe(
        'Retrait enregistré après coup',
      );
      expect(squash(items[0]?.querySelector('[data-trail-by]')?.textContent)).toMatch(
        /^Le 30\/11\/2026 à \d\d:00$/u,
      );
      expect(items[0]?.querySelector('[data-trail-reason]')).toBeNull();
      expect(items[0]?.querySelector('[data-trail-decision]')).toBeNull();
      expect(squash(items[1]?.querySelector('[data-trail-kind]')?.textContent)).toBe(
        'Un article remplacé',
      );
      expect(squash(items[1]?.querySelector('[data-trail-by]')?.textContent)).toMatch(/^Léa, le /u);
      expect(squash(items[1]?.querySelector('[data-trail-reason]')?.textContent)).toBe(
        'Autre — réalité',
      );
      expect(squash(items[1]?.querySelector('[data-trail-decision]')?.textContent)).toMatch(
        /^Décidé par Hugo le 01\/12\/2026/u,
      );
      expect(squash(items[1]?.querySelector('[data-trail-refusal]')?.textContent)).toBe(
        'Motif du refus : Pas de rupture ce jour-là',
      );
    });

    it.each([
      ['done', 'Fait'],
      ['pending', 'En attente de validation'],
      ['rejected', 'Refusé'],
      ['withdrawn', 'Retiré'],
      ['failed', 'Échoué'],
      ['draft', 'Brouillon'],
    ] as const)('dit l’état %s : « %s »', (state, label) => {
      const el = mount(null, [entry({ state })]);
      expect(squash(el.querySelector('[data-trail-state]')?.textContent)).toBe(label);
    });

    it.each([
      ['handover_recorded', 'Retrait enregistré après coup'],
      ['stop_handed_over', 'Arrêt constaté : remis'],
      ['stop_already_handed_over', 'Arrêt constaté : déjà remis'],
      ['stop_brought_back', 'Arrêt constaté : rapporté'],
      ['stop_order_cancelled', 'Arrêt constaté : commande annulée'],
      ['observed_cancellation', 'Annulation constatée'],
      ['delivered_correction', 'Livré corrigé'],
      ['supplement', 'Des articles en plus'],
      ['substitution', 'Un article remplacé'],
    ] as const)('nomme le geste %s : « %s »', (kind, label) => {
      const el = mount(null, [entry({ kind })]);
      expect(squash(el.querySelector('[data-trail-kind]')?.textContent)).toBe(label);
    });
  });

  it('une correction liste ce qu’elle a changé, unité au poids comprise', () => {
    const el = mount({
      role: 'origin',
      supplements: [],
      corrections: [
        {
          recordedAt: '2026-11-30T12:00:00.000Z',
          reason: 'Autre — réalité',
          current: true,
          supplementOrderId: null,
          approval: null,
          articles: [
            {
              sku: 'BUR',
              productName: 'Pain burger',
              saleUnit: 'piece',
              ordered: 80,
              delivered: 50,
            },
            { sku: 'COM', productName: 'Comté', saleUnit: 'weight', ordered: 1250, delivered: 750 },
          ],
        },
      ],
    });
    const items = [...el.querySelectorAll('[data-correction-articles] li')].map((li) =>
      squash(li.textContent),
    );
    expect(items[0]).toBe('Pain burger : 80 → 50');
    expect(items[1]).toMatch(/^Comté : 1,25\skg → 750\sg$/u);
  });

  it('le même article payé et offert, corrigé des deux côtés : deux entrées distinctes', () => {
    const paid = {
      sku: 'CID',
      productName: 'Cidre doux',
      saleUnit: 'piece' as const,
      ordered: 2,
      delivered: 1,
    };
    const el = mount({
      role: 'origin',
      supplements: [],
      corrections: [
        {
          recordedAt: '2026-11-30T12:00:00.000Z',
          reason: 'Autre — réalité',
          current: true,
          supplementOrderId: null,
          approval: null,
          articles: [paid, { ...paid, ordered: 3, delivered: 0, gift: true }],
        },
      ],
    });
    expect(
      [...el.querySelectorAll('[data-correction-articles] li')].map((li) => squash(li.textContent)),
    ).toEqual(['Cidre doux : 2 → 1', 'Cidre doux (offert) : 3 → 0']);
  });

  it('une correction sans articles servis ne montre pas de liste', () => {
    const el = mount({
      role: 'origin',
      supplements: [],
      corrections: [
        {
          recordedAt: '2026-11-30T12:00:00.000Z',
          reason: 'Autre',
          current: true,
          supplementOrderId: null,
          approval: null,
        },
      ],
    });
    expect(el.querySelector('[data-correction-articles]')).toBeNull();
  });
});
