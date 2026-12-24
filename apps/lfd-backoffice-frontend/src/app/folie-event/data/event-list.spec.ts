import { describe, expect, it } from 'vitest';

import { eventRow } from '../__tests__/fixtures';
import { cardOf, leadingSession, placeOf, seatsOf, tabOf, weeksOf } from './event-list';

const NOW = Date.parse('2027-01-06T10:00:00Z');
const session = (id: string, day: string) => ({
  id,
  startsAt: `${day}T18:30:00.000Z`,
  endsAt: `${day}T22:30:00.000Z`,
  capacity: 50,
  taken: 10,
});

describe('la liste des événements', () => {
  it('groupe les voisins par semaine, et nomme celles d’à côté', () => {
    const rows = [
      eventRow({ id: 'none', sessions: [] }),
      eventRow({ id: 'before', sessions: [session('a', '2027-01-03')] }),
      eventRow({ id: 'monday', sessions: [session('b', '2027-01-04')] }),
      eventRow({ id: 'sunday', sessions: [session('c', '2027-01-10')] }),
      eventRow({ id: 'next', sessions: [session('d', '2027-01-11')] }),
      eventRow({ id: 'later', sessions: [session('e', '2027-01-20')] }),
    ];
    expect(
      weeksOf(rows, NOW).map(({ title, dates, events }) => [title, dates, events.map((e) => e.id)]),
    ).toEqual([
      ['Sans date', null, ['none']],
      ['La semaine dernière', '28 déc. – 3 janv.', ['before']],
      ['Cette semaine', '4 – 10 janvier', ['monday', 'sunday']],
      ['La semaine prochaine', '11 – 17 janvier', ['next']],
      ['18 – 24 janvier', null, ['later']],
    ]);
  });

  it('se range à la prochaine séance, sinon à la dernière', () => {
    const sessions = [session('past', '2027-01-05'), session('next', '2027-01-07')];
    expect(leadingSession(eventRow({ sessions }), NOW)?.id).toBe('next');
    expect(leadingSession(eventRow({ sessions: sessions.slice(0, 1) }), NOW)?.id).toBe('past');
    expect(seatsOf(eventRow({ sessions }))).toEqual({ taken: 20, capacity: 100 });
  });

  it('dit les espaces, sinon le lieu ; une carte demande une séance', () => {
    expect(placeOf(eventRow({ spaces: ['Folie Ground'] }))).toBe('Folie Ground');
    expect(placeOf(eventRow())).toBe('Les Arcs');
    expect(cardOf(eventRow({ sessions: [] }), NOW)).toBeNull();
    expect(cardOf(eventRow(), NOW)).toMatchObject({ day: '2027-01-05', title: 'Fondance' });
  });

  it('un onglet inconnu ramène au premier', () => {
    expect(tabOf('past')).toBe('past');
    expect(tabOf('zut')).toBe('upcoming');
    expect(tabOf(undefined)).toBe('upcoming');
  });
});
