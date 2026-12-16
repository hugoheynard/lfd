import { describe, expect, it } from 'vitest';

import { instantDayLabel } from './instant-day';

describe('instantDayLabel', () => {
  it('lit le jour à Paris, pas en UTC', () => {
    expect(instantDayLabel('2025-07-10T22:30:00.000Z')).toBe('11 juillet 2025');
  });
});
