import type { RevenueBarsView, RevenueReportView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { revenueBarsOption } from '../revenue-bars-chart';
import { revenueChartOption } from '../revenue-chart';
import { deltaOf, percentOf } from '../revenue-format';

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

describe('revenueChartOption', () => {
  const totals = { orders: 0, revenueHtCents: 0, revenueTtcCents: 0, averageBasketHtCents: null };
  const point = (day: string, revenueHtCents: number) => ({ day, revenueHtCents });

  it("arrête la période d'avant plus courte au lieu de la faire tomber à zéro", () => {
    const view: RevenueReportView = {
      period: 'month',
      current: {
        ...totals,
        from: '2027-03-01',
        to: '2027-03-02',
        days: [point('2027-03-01', 1_050), point('2027-03-02', 0)],
      },
      previous: {
        ...totals,
        from: '2027-02-01',
        to: '2027-02-01',
        days: [point('2027-02-01', 200)],
      },
      byClientele: [],
      byFulfillment: [],
      topClients: [],
    };
    expect(revenueChartOption(view).series).toMatchObject([
      { data: [10.5, 0] },
      { data: [2, null] },
    ]);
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
    expect(revenueBarsOption(view, true).series).toMatchObject([
      { name: 'Total' },
      { name: 'B2B' },
      { name: 'B2C' },
      { name: 'Non renseigné' },
    ]);
    expect(revenueBarsOption(view, false).series).toHaveLength(1);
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
    expect(revenueBarsOption(weeks, false).xAxis).toMatchObject({
      data: ['30/11\nS49', '28/12\nS53', '04/01\nS1', '11/01\nen cours'],
    });
  });

  it('dit que la dernière barre est en cours', () => {
    expect(revenueBarsOption(view, false).xAxis).toMatchObject({
      data: ['nov. 2026', 'déc. 2026\nen cours'],
    });
  });
});
