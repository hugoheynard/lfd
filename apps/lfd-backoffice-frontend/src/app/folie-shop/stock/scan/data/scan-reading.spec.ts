import { describe, expect, it } from 'vitest';

import { queued } from '../../receiving/__tests__/receipt-fixture';
import { readingAge } from './scan-reading';

describe('readingAge', () => {
  it('dit une durée en secondes entières, et rien si l’horloge du poste a reculé', () => {
    const reading = queued('FS-A');
    const readAt = Date.parse(reading.readAt);
    expect(readingAge(reading, readAt + 90_900)).toBe(90);
    expect(readingAge(reading, readAt - 5_000)).toBeNull();
  });
});
