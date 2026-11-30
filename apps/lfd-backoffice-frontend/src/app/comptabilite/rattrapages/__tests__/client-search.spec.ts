import { describe, expect, it } from 'vitest';

import { matchesClient } from '../client-search';

describe('la recherche de client des rattrapages', () => {
  it('cherche dans chaque nom, sans casse ni accent', () => {
    expect(matchesClient('cafe', ['Le Comptoir', 'Café des Arts'])).toBe(true);
    expect(matchesClient('COMPTOIR', ['Le Comptoir', null])).toBe(true);
    expect(matchesClient('nord', ['Le Comptoir', 'Café des Arts'])).toBe(false);
  });

  it('vide ou blanche, tout répond', () => {
    expect(matchesClient('  ', ['Le Comptoir'])).toBe(true);
  });
});
