import { describe, expect, it } from 'vitest';

import { company } from '../__tests__/fixtures';
import {
  cadenceLabel,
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

  it('cadenceLabel nomme le jour de la semaine et l’écart', () => {
    // 2030-01-03 est un jeudi.
    expect(cadenceLabel('2030-01-03', 1)).toBe('Tous les jeudis');
    expect(cadenceLabel('2030-01-03', 2)).toBe('Un jeudi toutes les 2 semaines');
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
});
