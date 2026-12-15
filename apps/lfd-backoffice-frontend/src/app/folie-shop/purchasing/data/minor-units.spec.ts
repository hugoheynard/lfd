import { describe, expect, it } from 'vitest';

import { minorUnitsField, minorUnitsLabel, minorUnitsOf } from './minor-units';

describe('minorUnitsOf', () => {
  it('lit dans l’exposant de la devise, virgule ou point', () => {
    expect(minorUnitsOf('12,5', 2)).toBe(1250);
    expect(minorUnitsOf('12.50', 2)).toBe(1250);
    expect(minorUnitsOf('1 200', 0)).toBe(1200);
    expect(minorUnitsOf('1,234', 3)).toBe(1234);
  });

  it('ne passe pas par un flottant', () => {
    // 1,15 × 100 vaut 114,99999999999999 en binaire.
    expect(minorUnitsOf('1,15', 2)).toBe(115);
    expect(minorUnitsOf('19,99', 2)).toBe(1999);
  });

  it('refuse plus fin que la devise, plutôt que d’arrondir', () => {
    expect(minorUnitsOf('1,234', 2)).toBeNull();
    expect(minorUnitsOf('1,5', 0)).toBeNull();
  });

  it('refuse l’illisible et ce qui ne tient pas dans un entier exact', () => {
    for (const raw of ['', ',', '-3', 'douze', '1,2,3', '99999999999999999']) {
      expect(minorUnitsOf(raw, 2)).toBeNull();
    }
  });
});

describe('minorUnitsField et minorUnitsLabel', () => {
  it('rendent ce qui a été saisi', () => {
    expect(minorUnitsField(5, 2)).toBe('0,05');
    expect(minorUnitsField(1200, 0)).toBe('1200');
    expect(minorUnitsOf(minorUnitsField(123_456, 2), 2)).toBe(123_456);
  });

  it('disent la devise par son code', () => {
    expect(minorUnitsLabel(123_456_750, 2, 'USD')).toBe('1\u202f234\u202f567,50\u00a0USD');
    expect(minorUnitsLabel(1200, 0, 'JPY')).toBe('1\u202f200\u00a0JPY');
  });
});
