import { describe, expect, it } from 'vitest';

import { FLOW } from '../__tests__/value-fixture';
import { flowSteps } from './value-words';

const DAYS = { from: '2025-03-01', to: '2025-03-31' };

describe('flowSteps', () => {
  it('enchaîne le début, ce qui bouge, puis la fin', () => {
    const steps = flowSteps(FLOW, DAYS, '2025-04-02');
    expect(steps.map(({ key }) => key)).toEqual([
      'opening',
      'entries',
      'exits',
      'losses',
      'revaluations',
      'closing',
    ]);
    expect(steps.map(({ pieces }) => pieces)).toEqual([
      '10',
      '+\u00a05',
      '−\u00a03',
      '−\u00a01',
      '—',
      '= 11',
    ]);
    // Régression : les kits comptent dans les deux sens, et aucune étape ne le disait.
    expect(steps[1]?.detail).toContain('kits assemblés');
    expect(steps[2]?.detail).toContain('kits assemblés');
    expect(steps.at(-1)?.value).toMatch(/^= 115,00/u);
    expect(steps.at(-1)?.detail).toBe('Le 31 mars 2025 au soir');
  });

  it('une période qui comprend aujourd’hui finit maintenant', () => {
    expect(flowSteps(FLOW, DAYS, DAYS.to).at(-1)?.detail).toBe('Maintenant');
  });
});
