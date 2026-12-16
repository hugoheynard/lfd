import { describe, expect, it } from 'vitest';

import { dayLabel, instantDayLabel, momentLabel } from './day-label';

describe('les dates longues', () => {
  /** Régression : le premier du mois s'écrivait « 1 décembre ». */
  it('écrit le premier du mois « 1er », et lui seul', () => {
    expect(dayLabel('2026-12-01')).toBe('1er décembre 2026');
    expect(dayLabel('2026-12-11')).toBe('11 décembre 2026');
    expect(dayLabel('2026-12-21')).toBe('21 décembre 2026');
  });

  it('lit le jour et l’heure à Paris, pas en UTC', () => {
    expect(instantDayLabel('2025-06-30T22:30:00.000Z')).toBe('1er juillet 2025');
    expect(momentLabel('2025-06-30T22:30:00.000Z')).toBe('1er juillet 2025 à 00:30');
  });
});
