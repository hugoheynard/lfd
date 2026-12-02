import { describe, expect, it } from 'vitest';

import { shiftMonth } from './recap-wording';

describe('shiftMonth', () => {
  it('passe l’année dans les deux sens', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(shiftMonth('2026-05', 1)).toBe('2026-06');
  });
});
