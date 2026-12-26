import { TestBed } from '@angular/core/testing';
import { OrderDetail } from '@lfd/b2b-ui/order';
import type { AdminOrderAdjustments, CustomerOrderLineView } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { departedCells } from '../shortfall-remainder';
import { adminOrder } from './admin-order-fixture';

/** La fiche d'une commande qui porte le même article payé (2) ET offert (3). */
const PAID: CustomerOrderLineView = {
  sku: 'CID',
  productName: 'Cidre doux',
  unitPriceMillicents: 667_000,
  vatRate: 20,
  quantity: 2,
  saleUnit: 'piece',
  lineTotalCents: 1_334,
  pricing: null,
  allergens: null,
};
const OFFERED: CustomerOrderLineView = {
  ...PAID,
  unitPriceMillicents: 0,
  quantity: 3,
  lineTotalCents: 0,
  gift: true,
};
const GIFT = {
  sku: 'CID',
  productName: 'Cidre doux',
  quantity: 3,
  vatRate: 20,
  allergens: null,
  unitValueMillicents: 667_000,
  unitValueTtcCents: null,
};

const CORRECTED: AdminOrderAdjustments = {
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
          sku: 'CID',
          productName: 'Cidre doux',
          saleUnit: 'piece',
          ordered: 3,
          delivered: 2,
          gift: true,
        },
      ],
    },
  ],
};

const squash = (text: string | null | undefined): string =>
  (text ?? '').replace(/\s+/gu, ' ').trim();

function rowsOf(inputs: Readonly<Record<string, unknown>>): readonly HTMLElement[] {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(OrderDetail);
  fixture.componentRef.setInput('audience', 'staff');
  fixture.componentRef.setInput('selectableLines', true);
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  fixture.detectChanges();
  return [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('tbody tr')];
}

describe('la fiche de commande, même article payé et offert', () => {
  it.each([
    ['servi des deux façons', [PAID, OFFERED]],
    ['servi à part seulement', [PAID]],
  ])('%s : une ligne payée, une ligne offerte', (_name, lines) => {
    const rows = rowsOf({ order: { ...adminOrder(), lines, gifts: [GIFT] } });
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.querySelector('[data-line-gift]') !== null)).toEqual([
      false,
      true,
    ]);
    expect(squash(rows[0]?.textContent)).toContain('13,34');
    // Un cadeau n'a pas de prix à expliquer.
    expect(rows.map((row) => row.querySelector('[data-article-why]') !== null)).toEqual([
      true,
      false,
    ]);
  });

  it('la correction de la part offerte se lit sur la ligne offerte, pas sur la payée', () => {
    const rows = rowsOf({
      order: { ...adminOrder(), lines: [PAID, OFFERED], gifts: [GIFT] },
      adjustments: CORRECTED,
    });
    expect(rows[0]?.querySelector('[data-line-corrected]')).toBeNull();
    expect(squash(rows[1]?.querySelector('[data-line-corrected]')?.textContent)).toBe(
      '3 commandés · 2 livrés',
    );
  });

  it('la colonne « Parti » sert les payées d’abord', () => {
    const departed = departedCells(
      {
        reportedAt: '2030-01-01T05:00:00.000Z',
        lines: [{ sku: 'CID', due: 5, packed: 4, saleUnit: 'piece' }],
        decision: {
          decidedAt: '2030-01-01T06:00:00.000Z',
          remainder: 'abandoned',
          customerNotice: null,
          departing: [{ sku: 'CID', quantity: 4, saleUnit: 'piece' }],
        },
      },
      [OFFERED, PAID],
    );
    const rows = rowsOf({ order: { ...adminOrder(), lines: [PAID, OFFERED] }, departed });
    const said = rows.map((row) => squash(row.querySelector('[data-departed]')?.textContent));
    expect(said).toEqual(['2', '2 1 en reliquat']);
  });

  it('un article seulement offert garde ce qu’on dit de lui à sa référence', () => {
    const article = { ...CORRECTED.corrections[0]?.articles?.[0], gift: undefined };
    const rows = rowsOf({
      order: { ...adminOrder(), lines: [OFFERED] },
      adjustments: {
        ...CORRECTED,
        corrections: CORRECTED.corrections.map((one) => ({ ...one, articles: [article] })),
      },
    });
    expect(rows[0]?.querySelector('[data-line-corrected]')).not.toBeNull();
  });
});
