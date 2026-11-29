import { describe, expect, it } from 'vitest';

import { countsLine, flowRatePeriodBounds, rateLabel } from './flow-rate-wording';

/**
 * Les bornes des périodes, en jours de Paris et fin exclusive. `today` est un
 * paramètre : ces jours ne sont jamais comparés à l'horloge.
 */
describe('flowRatePeriodBounds', () => {
  it('ce mois-ci : du 1er au 1er du mois suivant, décembre compris', () => {
    expect(flowRatePeriodBounds('this-month', '2026-11-29')).toEqual({
      from: '2026-11-01',
      to: '2026-12-01',
    });
    expect(flowRatePeriodBounds('this-month', '2026-12-15')).toEqual({
      from: '2026-12-01',
      to: '2027-01-01',
    });
  });

  it('le mois dernier : janvier renvoie à décembre de l’année d’avant', () => {
    expect(flowRatePeriodBounds('last-month', '2027-01-04')).toEqual({
      from: '2026-12-01',
      to: '2027-01-01',
    });
  });

  it('les 12 dernières semaines : du lundi, semaine en cours comprise', () => {
    // Le 29 novembre 2026 est un dimanche : sa semaine commence le lundi 23.
    expect(flowRatePeriodBounds('twelve-weeks', '2026-11-29')).toEqual({
      from: '2026-09-07',
      to: '2026-11-30',
    });
    expect(flowRatePeriodBounds('twelve-weeks', '2026-11-30')).toEqual({
      from: '2026-09-14',
      to: '2026-12-07',
    });
  });
});

describe('les mots du taux', () => {
  it('accorde les comptes au singulier comme au pluriel', () => {
    expect(countsLine({ served: 1, adjusted: 1, suffering: 0, passed: 0, rate: 0 })).toBe(
      '1 commande servie · 1 rattrapée · 0 en souffrance · 0 passée',
    );
  });

  it('un taux nul sans commande servie n’existe pas', () => {
    expect(rateLabel(null)).toBeNull();
    expect(rateLabel(0)).toBe('0 %');
  });
});
