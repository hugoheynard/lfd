import { describe, expect, it } from 'vitest';

import { collectionLabel } from './manual-invoice-collection-label';

describe('le prélèvement d’une facture libre, en clair', () => {
  const day = '2027-01-15';
  const label = (
    state: Parameters<typeof collectionLabel>[0]['state'],
    over: { day?: string | null; debited?: boolean } = {},
    today = '2027-01-20',
  ) => collectionLabel({ state, day, debited: false, ...over }, today);

  it('dit la date attendue, ou « prochain » quand elle n’est pas connue', () => {
    expect(label('due')).toMatch(/^En attente du prélèvement du .*15/u);
    expect(label('due', { day: null })).toBe('En attente du prochain prélèvement');
  });

  it('ne dit « prélevée » qu’au jour du débit, pas dès le dépôt', () => {
    expect(label('collected', {}, '2027-01-10')).toMatch(/^Envoyée à la banque .*15/u);
    expect(label('collected', {}, day)).toMatch(/^Prélevée le .*15/u);
  });

  it('dit qu’il faut rembourser une facture créditée après son prélèvement', () => {
    expect(label('nothing_due', { day: null, debited: true })).toContain('à rembourser');
    expect(label('nothing_due', { day: null })).toContain('plus rien à prélever');
  });

  it('dit où aller quand la banque l’a renvoyée', () => {
    expect(label('returned', { day: null })).toContain('procédure de prélèvement');
  });
});
