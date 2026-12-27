import type { ProductionPlanArrestFallback } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { effectiveFallback, fallbackWaitsForNobody, momentInSentence } from './plan-arrest-words';

const EVE_23 = { daysBefore: 1, time: '23:00' };

describe('l’heure du secours — la plus tardive des deux', () => {
  it.each<[string, ProductionPlanArrestFallback, { daysBefore: number; time: string }, string]>([
    ['le jour même, après minuit', { daysBefore: 0, time: '04:00' }, EVE_23, 'le jour même à 4 h'],
    ['la veille, plus tard', { daysBefore: 1, time: '23:30' }, EVE_23, 'la veille à 23 h 30'],
    [
      'avant l’arrêt : l’arrêt compte',
      { daysBefore: 1, time: '20:00' },
      EVE_23,
      'la veille à 23 h',
    ],
    [
      'un rattrapage qui passe minuit',
      { daysBefore: 1, time: '23:30' },
      { daysBefore: 0, time: '00:30' },
      'le jour même à 0 h 30',
    ],
  ])('%s', (_case, fallback, stop, expected) => {
    expect(momentInSentence(effectiveFallback(fallback, stop))).toBe(expected);
  });

  it('à la même heure que l’arrêt, le plan n’attend personne', () => {
    expect(fallbackWaitsForNobody({ daysBefore: 1, time: '23:00' }, EVE_23)).toBe(true);
    expect(fallbackWaitsForNobody({ daysBefore: 1, time: '23:01' }, EVE_23)).toBe(false);
  });

  it('sans heure d’arrêt lue, garde l’heure réglée', () => {
    expect(effectiveFallback({ daysBefore: 0, time: '04:00' }, null)).toEqual({
      daysBefore: 0,
      time: '04:00',
    });
  });
});
