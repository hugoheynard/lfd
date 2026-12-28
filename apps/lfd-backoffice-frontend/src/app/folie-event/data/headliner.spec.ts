import { describe, expect, it } from 'vitest';

import { dashboard, weekSession } from '../__tests__/dashboard-fixtures';
import { countdownLabel, headlinerOf, smallSessions, whenLabel } from './headliner';

const at = (instant: string): number => Date.parse(instant);
const lesson = weekSession({
  sessionId: 's_cours',
  capacity: 30,
  startsAt: '2027-01-05T08:30:00.000Z',
  endsAt: '2027-01-05T09:30:00.000Z',
});
const dinner = weekSession({ sessionId: 's_diner', capacity: 120 });
const party = weekSession({
  sessionId: 's_dj',
  capacity: 210,
  day: '2027-01-07',
  startsAt: '2027-01-07T20:00:00.000Z',
  endsAt: '2027-01-08T01:00:00.000Z',
});

describe('la soirée phare', () => {
  const week = dashboard({ sessions: [lesson, dinner, party] });

  it('est la plus grande de celles à venir, pas la plus proche', () => {
    expect(headlinerOf(week, at('2027-01-05T06:00:00Z'))?.sessionId).toBe('s_dj');
  });

  it('le jour même, la soirée du soir passe devant une plus grande ; un petit cours, non', () => {
    const tuesday = { ...week, today: '2027-01-05' };
    expect(headlinerOf(tuesday, at('2027-01-05T06:00:00Z'))?.sessionId).toBe('s_diner');
    // Finie, elle laisse la place à la suivante.
    expect(headlinerOf(tuesday, at('2027-01-05T22:45:00Z'))?.sessionId).toBe('s_dj');
    const lessonOnly = dashboard({ today: '2027-01-05', sessions: [lesson, party] });
    expect(headlinerOf(lessonOnly, at('2027-01-05T06:00:00Z'))?.sessionId).toBe('s_dj');
  });

  it('celle mise en avant passe devant toutes, la plus proche s’il y en a deux', () => {
    const now = at('2027-01-05T06:00:00Z');
    const pushed = { ...lesson, featured: true };
    const both = [pushed, dinner, { ...party, featured: true }];
    const tuesday = dashboard({ today: '2027-01-05', sessions: both });
    expect(headlinerOf(tuesday, now)?.sessionId).toBe('s_cours');
    // Le cours est passé : reste l'autre.
    expect(headlinerOf(tuesday, at('2027-01-05T10:00:00Z'))?.sessionId).toBe('s_dj');
    const off = [{ ...pushed, status: 'cancelled' as const }, dinner];
    expect(headlinerOf(dashboard({ sessions: off }), now)?.sessionId).toBe('s_diner');
  });

  it('en cours, elle le reste ; finie, la semaine montre encore sa plus grande', () => {
    expect(headlinerOf(week, at('2027-01-08T00:30:00Z'))?.sessionId).toBe('s_dj');
    expect(headlinerOf(week, at('2027-01-20T00:00:00Z'))?.sessionId).toBe('s_dj');
  });

  it('à taille égale, la plus proche ; ni brouillon ni annulée', () => {
    const twin = { ...party, sessionId: 's_dj2', day: '2027-01-08' };
    const now = at('2027-01-05T06:00:00Z');
    expect(headlinerOf(dashboard({ sessions: [party, twin] }), now)?.sessionId).toBe('s_dj');
    const closed = [
      { ...party, status: 'cancelled' as const },
      { ...dinner, status: 'draft' as const },
    ];
    expect(headlinerOf(dashboard({ sessions: closed }), now)).toBeNull();
  });

  it('une séance trois fois plus petite que la plus grande est petite', () => {
    expect([...smallSessions([lesson, dinner, party])]).toEqual(['s_cours']);
    expect(smallSessions([lesson, { ...lesson, sessionId: 's_2' }]).size).toBe(0);
    expect(smallSessions([]).size).toBe(0);
  });
});

describe('quand', () => {
  it('se dit comme on parle, à l’heure de Paris', () => {
    expect(whenLabel(dinner, '2027-01-05')).toBe('Ce soir, 19:30');
    expect(whenLabel(lesson, '2027-01-05')).toBe('Aujourd’hui, 09:30');
    expect(whenLabel(party, '2027-01-05')).toBe('Jeudi 7 janvier, 21:00');
  });

  it.each([
    ['2027-01-04T20:00:00Z', 'Dans 3 jours'],
    ['2027-01-05T20:00:00Z', 'Dans 2 jours'],
    ['2027-01-05T21:00:00Z', 'Dans 47 h'],
    ['2027-01-07T08:40:00Z', 'Dans 11 h 20'],
    ['2027-01-07T18:55:00Z', 'Dans 1 h 05'],
    ['2027-01-07T19:48:00Z', 'Dans 12 min'],
    ['2027-01-07T20:00:00Z', 'En cours'],
    ['2027-01-08T01:00:00Z', 'Terminée'],
  ])('à %s : %s', (now, label) => {
    expect(countdownLabel(party, at(now))).toBe(label);
  });
});
