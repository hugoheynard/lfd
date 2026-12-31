import { describe, expect, it } from 'vitest';

import { businessDayStart } from '../business-day';
import { endDayHint, lastDayLabel, lastDayOf, tariffPeriod } from '../last-day';

/** Les dates sont le sujet : aucune n'est comparée à l'horloge. */
describe('le dernier jour d’un tarif', () => {
  /** Régression : une mercuriale finie au 31/12 s'affichait « au 31/12 », jour déjà au catalogue. */
  it('est la veille de la fin saisie, été comme hiver', () => {
    expect(lastDayOf(businessDayStart('2026-12-31')!)).toBe('2026-12-30');
    expect(lastDayOf(businessDayStart('2026-07-01')!)).toBe('2026-06-30');
    expect(lastDayOf(businessDayStart('2027-01-01')!)).toBe('2026-12-31');
  });

  it('lit une fin à minuit UTC comme minuit à Paris', () => {
    expect(lastDayOf('2026-12-31T00:00:00.000Z')).toBe('2026-12-30');
    expect(lastDayOf('2026-07-01T00:00:00.000Z')).toBe('2026-06-30');
  });

  it('garde le jour d’une fin en milieu de journée', () => {
    expect(lastDayOf('2026-12-31T14:30:00.000Z')).toBe('2026-12-31');
  });

  it('se dit en toutes lettres', () => {
    const from = businessDayStart('2026-01-01')!;
    const end = businessDayStart('2027-01-01')!;
    expect(lastDayLabel(end)).toBe('31/12/2026 inclus');
    expect(tariffPeriod(from, end)).toBe('du 01/01/2026 au 31/12/2026 inclus');
    expect(tariffPeriod(from, null)).toBe('depuis le 01/01/2026, sans fin');
  });

  it('prévient à la saisie que le jour choisi n’est plus au tarif', () => {
    expect(endDayHint('')).toBe('Le premier jour où ces prix ne s’appliquent plus.');
    expect(endDayHint('2026-12-31')).toBe('Ces prix s’appliquent jusqu’au 30/12/2026 inclus.');
  });
});
