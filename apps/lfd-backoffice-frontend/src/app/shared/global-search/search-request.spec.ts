import { describe, expect, it } from 'vitest';

import { searchRequestOf } from './search-request';

describe('Lire la saisie de la recherche globale', () => {
  it.each([
    ['49,09', 4909],
    ['49.09', 4909],
    ['49,9', 4990],
    ['49 €', 4900],
    ['49€', 4900],
    ['1 234,50 €', 123450],
    ['1234,50', 123450],
    ['0,50', 50],
  ])('« %s » est un montant', (typed, totalCents) => {
    expect(searchRequestOf(typed)).toEqual({ totalCents });
  });

  it.each(['1209', 'ORD-1209', '06.12', '06 12 34 56 78', '812 456 789', '49,099', 'gîte 49 €'])(
    '« %s » reste un texte',
    (text) => {
      expect(searchRequestOf(text)).toEqual({ text });
    },
  );
});
