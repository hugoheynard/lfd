import { describe, expect, it } from 'vitest';

import { event, session } from '../__tests__/fixtures';
import { openingSection, sectionsOf } from './event-sections';

const ALL = { guests: true, seating: true, door: true };
const STARTS = '2027-01-05T18:30:00.000Z';
const ENDS = '2027-01-05T22:30:00.000Z';
const dated = (change = {}) =>
  event({
    status: 'published',
    sessions: [{ ...session('s_1'), startsAt: STARTS, endsAt: ENDS }],
    ...change,
  });
const keys = (held = dated(), rights = ALL) => sectionsOf(held, rights).map(({ key }) => key);
const opens = (held = dated(), now = '2027-01-02T10:00:00Z', rights = ALL) =>
  openingSection(held, sectionsOf(held, rights), Date.parse(now));

describe('les onglets d’un événement', () => {
  it('un onglet qui n’aurait rien à montrer n’est pas là', () => {
    expect(keys()).toEqual(['organisation', 'fiche', 'billetterie', 'inscrits', 'porte']);
    expect(keys(dated({ needsSeatingPlan: true }))).toContain('tables');
    expect(keys(event({ needsSeatingPlan: true }))).toEqual([
      'organisation',
      'fiche',
      'billetterie',
      'inscrits',
    ]);
    expect(keys(dated(), { guests: false, seating: false, door: false })).toEqual([
      'organisation',
      'fiche',
      'billetterie',
    ]);
  });

  it('s’ouvre sur ce qu’on vient y faire : préparer, suivre, tenir la porte', () => {
    expect(opens(dated({ status: 'draft' }))).toBe('organisation');
    expect(opens()).toBe('inscrits');
    expect(opens(dated(), '2027-01-05T08:00:00Z')).toBe('porte');
    expect(opens(dated(), ENDS)).toBe('inscrits');
    expect(opens(dated({ status: 'cancelled' }), '2027-01-05T08:00:00Z')).toBe('inscrits');
  });

  it('sans le droit de l’onglet du moment, s’ouvre sur le suivant', () => {
    expect(opens(dated(), '2027-01-05T08:00:00Z', { ...ALL, door: false })).toBe('inscrits');
    expect(opens(dated(), undefined, { guests: false, seating: false, door: false })).toBe(
      'billetterie',
    );
  });
});
