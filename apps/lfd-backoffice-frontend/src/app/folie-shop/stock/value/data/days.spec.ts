import { describe, expect, it } from 'vitest';

import { dayBefore, finishedMonths, lastMonth, monthLabel, monthToDate } from './days';

describe('les jours de la valeur', () => {
  it('recule d’un jour, par-dessus un mois, un an ou une heure d’été', () => {
    expect(dayBefore('2024-03-01')).toBe('2024-02-29');
    expect(dayBefore('2025-01-01')).toBe('2024-12-31');
    expect(dayBefore('2025-03-31')).toBe('2025-03-30');
  });

  it('borne le mois en cours et le mois fini', () => {
    expect(monthToDate('2025-03-14')).toEqual({ from: '2025-03-01', to: '2025-03-14' });
    expect(lastMonth('2025-03-14')).toEqual({ from: '2025-02-01', to: '2025-02-28' });
  });

  it('ne propose que des mois finis', () => {
    expect(finishedMonths('2025-02-01', 3)).toEqual(['2025-01', '2024-12', '2024-11']);
    expect(monthLabel('2025-01')).toBe('janvier 2025');
  });
});
