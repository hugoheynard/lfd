import { describe, expect, it } from 'vitest';

import { centsOf, daysOf, eurosOf, hoursOf, minutesFromDays, minutesFromHours } from './amounts';

describe('centsOf', () => {
  it('lit des euros à virgule ou à point, sans flottant', () => {
    expect(centsOf('12,50')).toBe(1250);
    expect(centsOf('12.5')).toBe(1250);
    expect(centsOf('12')).toBe(1200);
    expect(centsOf(' 12,05 € ')).toBe(1205);
  });

  it('zéro est un prix', () => {
    expect(centsOf('0')).toBe(0);
  });

  it('refuse un troisième chiffre après la virgule, un mot, un vide', () => {
    expect(centsOf('12,345')).toBeNull();
    expect(centsOf('abc')).toBeNull();
    expect(centsOf('')).toBeNull();
    expect(centsOf('-3')).toBeNull();
  });
});

describe('eurosOf', () => {
  it('écrit des centimes comme on les saisit', () => {
    expect(eurosOf(1250)).toBe('12,50');
    expect(eurosOf(1205)).toBe('12,05');
    expect(eurosOf(1200)).toBe('12');
    expect(eurosOf(0)).toBe('0');
  });

  it('fait l’aller-retour avec centsOf', () => {
    for (const cents of [0, 5, 99, 1250, 123456]) {
      expect(centsOf(eurosOf(cents))).toBe(cents);
    }
  });
});

describe('minutes ↔ heures et jours', () => {
  it('convertit des heures et des jours en minutes entières', () => {
    expect(minutesFromHours(5)).toBe(300);
    expect(minutesFromHours(1.5)).toBe(90);
    expect(minutesFromDays(14)).toBe(20160);
    expect(minutesFromDays(0.5)).toBe(720);
  });

  it('arrondit une saisie qui ne tombe pas sur une minute', () => {
    expect(minutesFromHours(0.333)).toBe(20);
  });

  it('laisse passer l’absence', () => {
    expect(minutesFromHours(null)).toBeNull();
    expect(minutesFromDays(null)).toBeNull();
    expect(hoursOf(null)).toBeNull();
    expect(daysOf(null)).toBeNull();
  });

  it('revient des minutes', () => {
    expect(hoursOf(90)).toBe(1.5);
    expect(daysOf(20160)).toBe(14);
    expect(minutesFromHours(hoursOf(300))).toBe(300);
    expect(minutesFromDays(daysOf(2880))).toBe(2880);
  });
});
