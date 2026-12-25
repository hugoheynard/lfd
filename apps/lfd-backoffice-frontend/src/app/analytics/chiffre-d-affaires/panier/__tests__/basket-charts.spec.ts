import type { BasketPeriod, BasketTrendView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import {
  basketFlowOption,
  basketTiersOption,
  basketTrendOption,
  familyValues,
} from '../basket-charts';
import { centsGap, familyColorsOf, familyKeyOf } from '../basket-format';

const PAINS = { familyId: 'p', name: 'Pains' };
const OUTSIDE = { familyId: null, name: 'Hors catalogue' };
const VIEW: BasketTrendView = {
  grain: 'week',
  families: [PAINS, OUTSIDE],
  points: [
    {
      from: '2026-12-07',
      to: '2026-12-13',
      orders: 0,
      averageHtCents: null,
      medianHtCents: null,
      families: [
        { familyId: 'p', averageHtCents: 0 },
        { familyId: null, averageHtCents: 0 },
      ],
      tiers: { under_20: 0, from_20: 0, from_50: 0, from_100: 0 },
    },
    {
      from: '2026-12-14',
      to: '2026-12-16',
      orders: 4,
      averageHtCents: 4_000,
      medianHtCents: 2_500,
      families: [
        { familyId: 'p', averageHtCents: 3_000 },
        { familyId: null, averageHtCents: 1_000 },
      ],
      tiers: { under_20: 1, from_20: 2, from_50: 1, from_100: 0 },
    },
  ],
};

function dataOf(option: { series?: unknown }): unknown[] {
  const series = Array.isArray(option.series) ? option.series : [option.series];
  return series.map((one: { data?: unknown }) => one.data);
}

describe('les diagrammes du panier moyen', () => {
  it('une semaine sans commande laisse un trou, pas une chute à zéro', () => {
    expect(dataOf(basketTrendOption(VIEW))).toEqual([
      [null, 40],
      [null, 25],
    ]);
    expect(dataOf(basketTiersOption(VIEW))).toEqual([
      [null, 25],
      [null, 50],
      [null, 25],
      [null, 0],
    ]);
  });

  it('une catégorie se lit en euros, ou en part du panier', () => {
    expect(familyValues(VIEW, 0, 'euros')).toEqual([null, 30]);
    expect(familyValues(VIEW, 0, 'share')).toEqual([null, 75]);
  });

  it('le flux ne montre que ce qui a vendu, et rien sans commande', () => {
    const period: BasketPeriod = {
      from: '2026-12-01',
      to: '2026-12-16',
      orders: 1,
      averageHtCents: 3_000,
      medianHtCents: 3_000,
      flows: [{ familyId: 'p', tier: 'from_20', averageHtCents: 3_000 }],
    };
    const option = basketFlowOption(period, VIEW.families, familyColorsOf(VIEW.families));
    expect(option).toMatchObject({
      series: [
        {
          data: [{ name: 'p' }, { name: 'from_20' }],
          links: [{ source: 'p', target: 'from_20', value: 30 }],
        },
      ],
    });
    expect(basketFlowOption({ ...period, flows: [] }, VIEW.families, new Map())).toBeNull();
  });

  /** Régression : 22 familles pour 11 teintes, deux des plus grosses sortaient pareilles. */
  it('trente familles ont trente couleurs', () => {
    const families = Array.from({ length: 30 }, (_, index) => ({
      familyId: `f${String(index)}`,
      name: `Famille ${String(index)}`,
    }));
    expect(new Set(familyColorsOf(families).values()).size).toBe(31);
  });

  it('une catégorie garde sa couleur quel que soit l’ordre des ventes', () => {
    const other = { familyId: 'v', name: 'Viennoiseries' };
    const first = familyColorsOf([PAINS, other, OUTSIDE]);
    const second = familyColorsOf([other, OUTSIDE, PAINS, other]);
    expect([...second].sort()).toEqual([...first].sort());
    expect(first.get(familyKeyOf('p'))).not.toBe(first.get(familyKeyOf('v')));
  });

  it('un écart se dit avec son signe', () => {
    expect(centsGap(190, 0)).toMatch(/^\+1,90/u);
    expect(centsGap(0, 40)).toMatch(/^−0,40/u);
    expect(centsGap(5, 5)).toBe('Stable');
  });
});
