import { describe, expect, it } from 'vitest';

import { company } from '../__tests__/fixtures';
import {
  periodsLabel,
  slotsLabel,
  choiceLabel,
  choiceOptions,
  companyName,
  companyOptions,
  startLabel,
} from './labels';

describe('labels', () => {
  it('choiceOptions garde le choix tenu même archivé, sans le doubler', () => {
    const choices = [{ id: 'a', name: 'A' }];
    expect(choiceOptions(choices, { id: 'old', name: 'Ancien', archived: true })).toEqual([
      { value: 'a', label: 'A' },
      { value: 'old', label: 'Ancien (archivé)' },
    ]);
    expect(choiceOptions(choices, { id: 'a', name: 'A', archived: false })).toEqual([
      { value: 'a', label: 'A' },
    ]);
    expect(choiceOptions(choices, null)).toEqual([{ value: 'a', label: 'A' }]);
  });

  it('choiceLabel dit l’absence et l’archivage', () => {
    expect(choiceLabel(null)).toBe('—');
    expect(choiceLabel({ id: 'x', name: 'Cave', archived: false })).toBe('Cave');
    expect(choiceLabel({ id: 'x', name: 'Cave', archived: true })).toBe('Cave (archivé)');
  });

  it('slotsLabel dit les jours et l’heure de chaque créneau', () => {
    // 2030-01-03 est un jeudi.
    const evening = { weekdays: [1, 2, 3, 4, 5], startTime: '17:30' };
    const morning = { weekdays: [3], startTime: '09:30' };
    expect(slotsLabel([evening, morning], 1)).toBe('lun–ven 17:30 · mer 09:30');
    const perDay = [1, 2, 3, 4, 5].map((day) => ({ weekdays: [day], startTime: '09:30' }));
    expect(slotsLabel(perDay, 1)).toBe('lun–ven 09:30');
    expect(slotsLabel([{ ...morning, weekdays: [1, 2] }], 2)).toBe(
      'lun, mar 09:30 · toutes les 2 semaines',
    );
    expect(slotsLabel([{ ...morning, weekdays: [1, 3, 5] }], 1)).toBe('lun, mer, ven 09:30');
    expect(slotsLabel([{ ...morning, weekdays: [1, 2, 3, 4, 5, 6, 7] }], 1)).toBe(
      'tous les jours 09:30',
    );
  });

  it('companyOptions écarte les sociétés archivées ; companyName dit l’inconnue', () => {
    const companies = [company('a'), company('b', true)];
    expect(companyOptions(companies)).toEqual([{ value: 'a', label: 'Société a' }]);
    expect(companyName(companies, 'b')).toBe('Société b');
    expect(companyName(companies, 'z')).toBe('Société inconnue');
  });

  it('startLabel dit l’heure de Paris, et l’absence de séance', () => {
    expect(startLabel(null)).toBe('Sans séance');
    // 21:00 UTC en hiver = 22:00 à Paris.
    expect(startLabel('2030-01-03T21:00:00.000Z')).toContain('22:00');
  });

  it('dit les périodes à la suite, et compte les exceptions', () => {
    const range = (startsOn: string, endsOn = startsOn) => ({ startsOn, endsOn });
    const noel = range('2030-12-19', '2031-01-03');
    expect(periodsLabel({ periods: [noel], exceptions: [] })).toMatch(
      /^du jeu\. 19 déc\. 2030 au ven\. 3 janv\. 2031$/u,
    );
    expect(
      periodsLabel({ periods: [noel, range('2031-02-06')], exceptions: [range('2031-01-01')] }),
    ).toMatch(/, puis le jeu\. 6 févr\. 2031, sauf une exception$/u);
  });
});
