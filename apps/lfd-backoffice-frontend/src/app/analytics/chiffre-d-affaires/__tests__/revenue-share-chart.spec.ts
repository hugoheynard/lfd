import { describe, expect, it } from 'vitest';

import type { ShareRow } from '../revenue-format';
import { revenueShareChartOption } from '../revenue-share-chart';

function row(key: string, revenueHtCents: number): ShareRow {
  return {
    key,
    label: key,
    orders: '1',
    revenue: '',
    revenueHtCents,
    percent: '',
    delta: { label: 'Stable', tone: 'flat' },
  };
}

describe('revenueShareChartOption', () => {
  it('dessine une part par ligne, en euros, le total au centre', () => {
    const option = revenueShareChartOption(
      [row('Retrait', 15_000), row('Livraison', 5_050)],
      '200,50 €',
    );
    expect(option?.title).toMatchObject({ text: '200,50 €' });
    expect(option?.series).toMatchObject([
      {
        type: 'pie',
        data: [
          { name: 'Retrait', value: 150 },
          { name: 'Livraison', value: 50.5 },
        ],
      },
    ]);
  });

  it('ne dessine rien sans vente', () => {
    expect(revenueShareChartOption([row('Retrait', 0), row('Livraison', 0)], '0,00 €')).toBeNull();
    expect(revenueShareChartOption([], '0,00 €')).toBeNull();
  });
});
