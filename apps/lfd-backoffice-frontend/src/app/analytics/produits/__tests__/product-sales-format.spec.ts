import { describe, expect, it } from 'vitest';

import { dormantDaysOf, gapLabel, quantityLabel } from '../product-sales-format';

describe('quantityLabel', () => {
  it('compte les pièces', () => {
    expect(quantityLabel(12, 0)).toBe('12 pièces');
    expect(quantityLabel(1, 0)).toBe('1 pièce');
  });

  it('dit le poids en kilos au-delà d’un kilo, en grammes en deçà', () => {
    expect(quantityLabel(0, 3_400)).toBe('3,4 kg');
    expect(quantityLabel(0, 850)).toBe('850 g');
  });

  it('n’additionne jamais grammes et pièces', () => {
    expect(quantityLabel(12, 3_400)).toBe('12 pièces · 3,4 kg');
  });

  it('met un tiret quand rien ne s’est vendu', () => {
    expect(quantityLabel(0, 0)).toBe('—');
  });
});

describe('gapLabel', () => {
  it('signe l’écart des lignes sur le CA marchandises', () => {
    expect(gapLabel(12_000, 10_000).startsWith('+')).toBe(true);
    expect(gapLabel(10_000, 12_000).startsWith('−')).toBe(true);
    expect(gapLabel(10_000, 10_000)).toBe('aucun écart');
  });
});

describe('dormantDaysOf', () => {
  it('ne rend que les seuils proposés', () => {
    expect(dormantDaysOf('60')).toBe(60);
    expect(dormantDaysOf('7')).toBeNull();
  });
});
