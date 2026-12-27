import { describe, expect, it } from 'vitest';

import { autoCloseAheadLabel, manualArrestLabel } from './auto-close-label';

/** Les instants sont le SUJET, comparés à un `now` fixé — jamais à l'horloge. */
describe('autoCloseAheadLabel', () => {
  const NOW = new Date('2026-10-05T18:00:00.000Z');

  it('dit l’arrêt à venir, à l’heure de Paris', () => {
    // 21:00 UTC un lundi d'octobre = 23:00 à Paris.
    expect(autoCloseAheadLabel('2026-10-05T21:00:00.000Z', NOW)).toBe(
      'Arrêt automatique lundi à 23:00',
    );
  });

  it('se tait une fois l’instant passé, et sans heure limite', () => {
    expect(autoCloseAheadLabel('2026-10-05T18:00:00.000Z', NOW)).toBeNull();
    expect(autoCloseAheadLabel(null, NOW)).toBeNull();
  });
});

describe('manualArrestLabel', () => {
  const NOW = new Date('2026-10-05T18:00:00.000Z');
  const closesAt = '2026-10-05T21:00:00.000Z';
  // 03:00 UTC un mardi d'octobre = 05:00 à Paris.
  const fallbackAt = '2026-10-06T03:00:00.000Z';

  it('se tait en automatique', () => {
    expect(manualArrestLabel({ closesAt }, NOW)).toBeNull();
  });

  it('avant l’heure, dit à partir de quand', () => {
    expect(
      manualArrestLabel({ closesAt, manualArrest: { awaiting: false, fallbackAt } }, NOW),
    ).toBe('À arrêter à la main, à partir de lundi à 23:00');
  });

  it('l’heure passée, dit que le plan attend et quand le secours sonne', () => {
    const later = new Date('2026-10-05T22:00:00.000Z');
    expect(
      manualArrestLabel({ closesAt, manualArrest: { awaiting: true, fallbackAt } }, later),
    ).toBe('À arrêter. Arrêt de secours mardi à 05:00');
  });

  it('le secours passé, se tait', () => {
    const after = new Date('2026-10-06T04:00:00.000Z');
    expect(
      manualArrestLabel({ closesAt, manualArrest: { awaiting: false, fallbackAt } }, after),
    ).toBeNull();
  });
});
