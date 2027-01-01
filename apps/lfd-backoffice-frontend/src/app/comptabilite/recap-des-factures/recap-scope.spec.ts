import { describe, expect, it } from 'vitest';

import { ALL_MONTHS, currentMonth, monthDays, scopeFromParams } from './recap-scope';

/** Le « mois en cours » est donné : aucune de ces dates n'est comparée à l'horloge. */
const TODAY = '2026-12';
const scope = (params: Record<string, string>): string =>
  scopeFromParams((name) => params[name] ?? null, TODAY);

describe('currentMonth', () => {
  /** Régression : en UTC, la page s'ouvrait sur le mois d'avant la nuit du 1er. */
  it('le 1er à 0 h 30 à Paris, c’est déjà le nouveau mois', () => {
    expect(currentMonth(new Date('2026-11-30T23:30:00.000Z'))).toBe('2026-12');
  });
});

describe('scopeFromParams', () => {
  it('sans rien : le mois en cours', () => {
    expect(scope({})).toBe(TODAY);
  });

  it('un mois nommé, « tous », et une valeur illisible', () => {
    expect(scope({ mois: '2026-10' })).toBe('2026-10');
    expect(scope({ mois: 'tous' })).toBe(ALL_MONTHS);
    expect(scope({ mois: '2026-13' })).toBe(TODAY);
  });

  it('un mois à venir retombe sur le mois en cours', () => {
    expect(scope({ mois: '2027-03' })).toBe(TODAY);
  });

  it('un ancien lien : ses bornes dans un mois ouvrent ce mois, sinon tous les mois', () => {
    expect(scope({ du: '2026-10-01', au: '2026-10-31' })).toBe('2026-10');
    expect(scope({ du: '2026-10-01', au: '2026-11-30' })).toBe(ALL_MONTHS);
    expect(scope({ du: '2026-10-01' })).toBe(ALL_MONTHS);
  });
});

describe('monthDays', () => {
  it('borne le mois, février bissextile compris', () => {
    expect(monthDays('2026-12')).toEqual({ first: '2026-12-01', last: '2026-12-31' });
    expect(monthDays('2028-02')).toEqual({ first: '2028-02-01', last: '2028-02-29' });
  });
});
