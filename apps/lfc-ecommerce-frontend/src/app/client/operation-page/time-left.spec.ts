import { describe, expect, it } from 'vitest';

import { isReached, timeLeftUntil } from './time-left';

const OPENING = '2026-12-26T07:00:00.000Z';

describe('timeLeftUntil', () => {
  it('découpe le temps restant', () => {
    expect(timeLeftUntil(OPENING, new Date('2026-12-24T05:58:57.000Z'))).toEqual({
      days: 2,
      hours: 1,
      minutes: 1,
      seconds: 3,
    });
  });

  it('garde une seconde tant que l’heure n’est pas atteinte', () => {
    expect(timeLeftUntil(OPENING, new Date('2026-12-26T06:59:59.900Z'))?.seconds).toBe(1);
  });

  it('rend null à l’heure dite, après, et pour un instant illisible', () => {
    expect(timeLeftUntil(OPENING, new Date(OPENING))).toBeNull();
    expect(timeLeftUntil(OPENING, new Date('2027-01-01T00:00:00.000Z'))).toBeNull();
    expect(timeLeftUntil('bientôt', new Date(OPENING))).toBeNull();
  });
});

describe('isReached', () => {
  it('ne tient jamais un instant illisible pour atteint', () => {
    expect(isReached(OPENING, new Date(OPENING))).toBe(true);
    expect(isReached('bientôt', new Date(OPENING))).toBe(false);
  });
});
