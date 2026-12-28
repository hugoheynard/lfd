import { describe, expect, it } from 'vitest';

import { dashboard, weekSession } from '../__tests__/dashboard-fixtures';
import {
  daysOf,
  fillingRate,
  growthOf,
  hoursOfSession,
  shiftedWeek,
  shortWeekLabel,
  weekLabel,
} from './week';

describe('la semaine à l’écran', () => {
  it('va du lundi au dimanche, jours vides compris', () => {
    const days = daysOf(dashboard());
    expect(days.map(({ weekday, date }) => `${weekday} ${date}`)).toEqual([
      'lundi 4 janvier',
      'mardi 5 janvier',
      'mercredi 6 janvier',
      'jeudi 7 janvier',
      'vendredi 8 janvier',
      'samedi 9 janvier',
      'dimanche 10 janvier',
    ]);
    expect(days.map(({ sessions }) => sessions.length)).toEqual([0, 1, 0, 0, 0, 0, 0]);
    expect(days.filter(({ today }) => today).map(({ day }) => day)).toEqual(['2027-01-06']);
  });

  it('se nomme et se décale, d’une année à l’autre', () => {
    expect(weekLabel('2026-12-28')).toBe('Du 28 décembre au 3 janvier 2027');
    expect(shortWeekLabel('2026-12-28')).toBe('28 déc. – 3 janv.');
    expect(shortWeekLabel('2027-01-04')).toBe('4 – 10 janvier');
    expect(shiftedWeek('2026-12-28', 1)).toBe('2027-01-04');
    expect(shiftedWeek('2027-01-04', -1)).toBe('2026-12-28');
  });

  it('dit les heures de Paris', () => {
    expect(hoursOfSession(weekSession())).toBe('19:30 – 23:30');
  });
});

describe('les chiffres', () => {
  it('aucun remplissage sans place ; au-delà de la jauge, plus de 100', () => {
    expect(fillingRate(0, 0)).toBeNull();
    expect(fillingRate(1, 3)).toBe(33);
    expect(fillingRate(33, 30)).toBe(110);
  });

  it.each([
    [56, 50, '+12 % par rapport à la semaine d’avant, à la même heure.', 'up'],
    [40, 50, '−20 % par rapport à la semaine d’avant, à la même heure.', 'down'],
    [50, 50, 'Autant que la semaine d’avant, à la même heure.', 'flat'],
    [1000, 1001, 'À peu près autant que la semaine d’avant, à la même heure.', 'flat'],
    // Depuis zéro, « +∞ % » ne veut rien dire.
    [5, 0, 'Rien la semaine d’avant, à la même heure.', 'up'],
  ])('%i face à %i', (current, previous, text, trend) => {
    expect(growthOf(current, previous, true)).toMatchObject({ text, trend });
  });

  it('se dit aussi en deux mots, pour le téléphone', () => {
    const short = (now: number, before: number) => growthOf(now, before, true).short;
    expect([short(56, 50), short(40, 50), short(5, 5), short(5, 0)]).toEqual([
      '+12 %',
      '−20 %',
      '=',
      'rien avant',
    ]);
  });

  it('une semaine finie se compare entière', () => {
    expect(growthOf(2, 1, false).text).toBe('+100 % par rapport à la semaine d’avant.');
  });
});
