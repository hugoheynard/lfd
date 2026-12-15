import type { RevenueBarsView, RevenueReportView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { revenueBarsOption } from '../revenue-bars-chart';
import { revenueChartOption } from '../revenue-chart';
import {
  activityRowsOf,
  deltaOf,
  percentOf,
  proRevenueHtCents,
  shortEuros,
  monthLabel,
  shiftMonth,
} from '../revenue-format';

const NO_DELIVERY = {
  orders: 0,
  revenueHtCents: 0,
  feesHtCents: 0,
  offeredOrders: 0,
  offeredClients: 0,
  offeredCompanies: 0,
  waivedHtCents: 0,
  waivedByThresholdHtCents: 0,
  waivedByPromotionHtCents: 0,
};

describe('deltaOf', () => {
  it('dit le sens par le signe', () => {
    expect(deltaOf(150, 100)).toEqual({ label: '+50 %', tone: 'up' });
    expect(deltaOf(75, 100)).toEqual({ label: '−25 %', tone: 'down' });
    expect(deltaOf(100, 100).tone).toBe('flat');
  });

  it("n'invente pas de pourcentage sans rien avant", () => {
    expect(deltaOf(100, 0).label).toBe('Rien à comparer');
    expect(deltaOf(null, 100).label).toBe('Rien à comparer');
  });
});

it('percentOf rend un tiret quand le total est nul', () => {
  expect(percentOf(0, 0)).toBe('—');
  expect(percentOf(1, 4)).toBe('25 %');
});

it.each([
  [0, ''],
  [949.6, '950 €'],
  [999.6, '1 k€'],
  [4_126.4, '4,1 k€'],
  [16_700, '16,7 k€'],
  [999_960, '1 M€'],
  [1_234_567, '1,2 M€'],
])('shortEuros(%s) tient sur une barre : %s', (euros, label) => {
  expect(shortEuros(euros)).toBe(label);
});

describe('revenueChartOption', () => {
  const totals = { orders: 0, revenueHtCents: 0, revenueTtcCents: 0, averageBasketHtCents: null };
  const point = (day: string, cumulativeHtCents: number) => ({
    day,
    revenueHtCents: 0,
    cumulativeHtCents,
  });

  it("arrête la période d'avant plus courte au lieu de la faire tomber à zéro", () => {
    const view: RevenueReportView = {
      period: 'month',
      current: {
        ...totals,
        from: '2027-03-01',
        to: '2027-03-02',
        days: [point('2027-03-01', 1_050), point('2027-03-02', 2_050)],
      },
      previous: {
        ...totals,
        revenueHtCents: 200,
        from: '2027-02-01',
        to: '2027-02-01',
        days: [point('2027-02-01', 200)],
      },
      byClientele: [],
      byFulfillment: [],
      byActivity: [],
      deliveryFees: { current: NO_DELIVERY, previous: NO_DELIVERY },
      topClients: [],
    };
    expect(revenueChartOption(view).series).toMatchObject([
      { data: [10.5, 20.5] },
      { data: [2, null] },
    ]);
    const nothingBefore = { ...view, previous: { ...view.previous, revenueHtCents: 0 } };
    expect(revenueChartOption(nothingBefore).series).toHaveLength(1);
  });
});

describe('revenueBarsOption', () => {
  const view: RevenueBarsView = {
    grain: 'month',
    bars: [
      {
        from: '2026-11-01',
        to: '2026-11-30',
        orders: 1,
        revenueHtCents: 1_000,
        byClienteleHtCents: { pro: 600, public: 300, unknown: 100 },
      },
      {
        from: '2026-12-01',
        to: '2026-12-11',
        orders: 0,
        revenueHtCents: 0,
        byClienteleHtCents: { pro: 0, public: 0, unknown: 0 },
      },
    ],
  };

  it('montre ce qui manque au B2B + B2C au lieu de le taire', () => {
    expect(revenueBarsOption(view, true, true).series).toMatchObject([
      { name: 'Total' },
      { name: 'B2B' },
      { name: 'B2C' },
      { name: 'Non renseigné' },
    ]);
    expect(revenueBarsOption(view, false, true).series).toHaveLength(1);
  });

  it('numérote les semaines sous leur date, sauf celle en cours', () => {
    const week = (from: string) => ({
      from,
      to: from,
      orders: 0,
      revenueHtCents: 0,
      byClienteleHtCents: { pro: 0, public: 0, unknown: 0 },
    });
    // 2026 a 53 semaines : le 28 décembre est en S53, le 4 janvier en S1.
    const weeks: RevenueBarsView = {
      grain: 'week',
      bars: ['2026-11-30', '2026-12-28', '2027-01-04', '2027-01-11'].map(week),
    };
    expect(revenueBarsOption(weeks, false, true).xAxis).toMatchObject({
      data: ['30/11\nS49', '28/12\nS53', '04/01\nS1', '11/01\nen cours'],
    });
  });

  it("n'écrit le montant qu'au-dessus du total", () => {
    const labels = (amounts: boolean) => {
      const { series } = revenueBarsOption(view, true, amounts);
      return (Array.isArray(series) ? series : []).map((one) => 'label' in one);
    };
    expect(labels(true)).toEqual([true, false, false, false]);
    expect(labels(false)).toEqual([false, false, false, false]);
  });

  it('dit que la dernière barre est en cours', () => {
    expect(revenueBarsOption(view, false, true).xAxis).toMatchObject({
      data: ['nov. 2026', 'déc. 2026\nen cours'],
    });
  });
});

describe('shiftMonth', () => {
  it('passe les années dans les deux sens', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-06', -18)).toBe('2024-12');
  });
});

describe('monthLabel', () => {
  it('écrit le mois en toutes lettres', () => {
    expect(monthLabel('2026-11')).toBe('novembre 2026');
  });
});

describe('activityRowsOf', () => {
  const shares = [
    {
      key: 'f1',
      label: 'Restauration',
      orders: 2,
      revenueHtCents: 3_000,
      previousRevenueHtCents: 0,
    },
    {
      key: 'other',
      label: 'Autre activité',
      orders: 1,
      revenueHtCents: 1_000,
      previousRevenueHtCents: 0,
    },
  ];

  it('prend les libellés du serveur et calcule les parts sur le CA pro', () => {
    const pro = proRevenueHtCents(shares);
    expect(pro).toBe(4_000);
    expect(activityRowsOf(shares, pro).map((row) => [row.label, row.percent])).toEqual([
      ['Restauration', '75 %'],
      ['Autre activité', '25 %'],
    ]);
  });
});
