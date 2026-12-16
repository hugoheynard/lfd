import { describe, expect, it } from 'vitest';

import { centsLabel, eurosLabel, signedEurosLabel } from './stock-euros';

/** Les espaces insécables d'`Intl` rendus lisibles. */
const plain = (label: string): string => label.replace(/\s/gu, ' ');

describe('les euros du stock', () => {
  it('arrondit au centime, la moitié vers l’extérieur, des deux côtés de zéro', () => {
    expect(plain(eurosLabel('1250499'))).toBe('12,50 €');
    expect(plain(eurosLabel('1250500'))).toBe('12,51 €');
    expect(plain(eurosLabel('-1250500'))).toBe('− 12,51 €');
    expect(plain(eurosLabel('-499'))).toBe('0,00 €');
  });

  it('reste juste au-delà de ce qu’un flottant tient', () => {
    // 9 007 199 254 740 993 vaut un de moins une fois passé en flottant.
    expect(plain(eurosLabel('9007199254740993500'))).toContain('90 071 992 547 409,9');
    expect(plain(eurosLabel('9007199254740500'))).toBe('90 071 992 547,41 €');
  });

  it('écrit un dépassement avec le même signe que les pièces', () => {
    expect(plain(centsLabel(-1250))).toBe('− 12,50 €');
    expect(plain(centsLabel(1250))).toBe('12,50 €');
  });

  it('signe ce qui entre, pas un zéro', () => {
    expect(plain(signedEurosLabel('100000'))).toBe('+ 1,00 €');
    expect(plain(signedEurosLabel('-100000'))).toBe('− 1,00 €');
    expect(plain(signedEurosLabel('0'))).toBe('0,00 €');
  });
});
