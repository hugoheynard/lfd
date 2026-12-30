import type { OrderQuoteCutoffView } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { particularRefusalText } from './particular-limit-refusal';

const PAST = { code: 'orders.cutoff.past', message: 'Il est trop tard.' };
const LINES = [
  { sku: 'PIZ', name: 'Mini pizza' },
  { sku: 'GOU', name: 'Gougères' },
];

function closedBy(...skus: string[]): OrderQuoteCutoffView {
  return {
    status: 'closed',
    until: null,
    exceeded: [],
    closedByItemLimit: skus.map((sku) => ({ sku, exceedable: false })),
  };
}

/** Régression (2026-12-30) : « trop tard à cette date » cachait qu'un seul produit fermait. */
describe('particularRefusalText — nommer le produit qui ferme', () => {
  it('🔴 un seul produit ferme : il est nommé, pas la date', () => {
    const text = particularRefusalText(PAST, closedBy('GOU'), LINES);
    expect(text).toContain('« Gougères » ne se commande plus pour ce jour');
    expect(text).not.toContain('pizza');
  });

  it('la journée ferme toutes les lignes, ou l’avis manque : le message du serveur', () => {
    expect(particularRefusalText(PAST, closedBy('GOU', 'PIZ'), LINES)).toBe(PAST.message);
    expect(particularRefusalText(PAST, closedBy(), LINES)).toBe(PAST.message);
    expect(particularRefusalText(PAST, null, LINES)).toBe(PAST.message);
  });

  it('un autre refus garde ses mots', () => {
    const other = { code: 'orders.line.x', message: 'Autre refus.' };
    expect(particularRefusalText(other, closedBy('GOU'), LINES)).toBe('Autre refus.');
  });
});
