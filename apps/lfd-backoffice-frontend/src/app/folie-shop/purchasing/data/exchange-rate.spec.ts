import { describe, expect, it } from 'vitest';

import { microsLabel, perEuroErrors, perEuroOf } from './exchange-rate';

describe('perEuroOf', () => {
  it('lit une virgule ou un point, sans flottant, et refuse zéro ou sept décimales', () => {
    expect(perEuroOf(' 1,0832 ')).toBe('1.0832');
    expect(perEuroOf('7.2')).toBe('7.2');
    for (const raw of ['0', '0,00', '1,0000001', 'un', '-1']) {
      expect(perEuroOf(raw)).toBeNull();
      expect(perEuroErrors(raw)).toHaveLength(1);
    }
    expect(perEuroErrors('')).toEqual([]);
  });
});

describe('microsLabel', () => {
  it('rend le taux figé tel qu’on l’a saisi', () => {
    expect(microsLabel('1083200')).toBe('1,0832');
    expect(microsLabel('1000000')).toBe('1');
    expect(microsLabel('6400')).toBe('0,0064');
  });
});
