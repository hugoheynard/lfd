import type { DayOrderMixView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { deltaLabel, orderMixRows } from '../order-mix-rows';

const counts = (pro: number, pub: number) => ({ pro, public: pub, unknown: 0, total: pro + pub });

function view(rows: DayOrderMixView['rows'], total = counts(0, 0)): DayOrderMixView {
  return { date: '2030-01-15', rows, total };
}

describe('orderMixRows', () => {
  it('rapproche chaque ligne de la semaine d’avant par son site', () => {
    const today = view(
      [
        { kind: 'pickup', siteId: 's1', label: 'Atelier', counts: counts(2, 1) },
        { kind: 'delivery', counts: counts(1, 0) },
      ],
      counts(3, 1),
    );
    const before = view(
      [
        { kind: 'pickup', siteId: 's1', label: 'Ancien nom', counts: counts(1, 0) },
        { kind: 'delivery', counts: counts(0, 0) },
      ],
      counts(1, 0),
    );

    const rows = orderMixRows(today, { dayBefore: null, lastWeek: before });

    expect(rows.map((row) => [row.label, row.total, row.lastWeek])).toEqual([
      ['Retrait — Atelier', 3, 1],
      ['Livraison', 1, 0],
      ['Total', 4, 1],
    ]);
  });

  it('compte 0 pour un point absent la semaine d’avant, et rien si elle n’a pas été lue', () => {
    const today = view([{ kind: 'pickup', siteId: 's2', label: 'Boutique', counts: counts(1, 0) }]);

    expect(orderMixRows(today, { dayBefore: null, lastWeek: view([]) })[0]?.lastWeek).toBe(0);
    expect(orderMixRows(today, { dayBefore: null, lastWeek: null })[0]?.lastWeek).toBeNull();
  });

  it('compare aussi à la veille, ligne par ligne', () => {
    const today = view([{ kind: 'delivery', counts: counts(2, 0) }], counts(2, 0));
    const dayBefore = view([{ kind: 'delivery', counts: counts(5, 0) }], counts(5, 0));

    const rows = orderMixRows(today, { dayBefore, lastWeek: null });

    expect(rows.map((row) => row.dayBefore)).toEqual([5, 5]);
  });

  it('dit l’écart avec son signe', () => {
    expect(deltaLabel(5, 3)).toBe('+2');
    expect(deltaLabel(3, 5)).toBe('−2');
    expect(deltaLabel(3, 3)).toBe('=');
    expect(deltaLabel(3, null)).toBeNull();
  });
});
