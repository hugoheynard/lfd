import { describe, expect, it } from 'vitest';

import { weekSession } from '../__tests__/dashboard-fixtures';
import { isFull, isOver, saleLabel } from './session-sale';

const BEFORE = Date.parse('2027-01-05T10:00:00Z');
const DURING = Date.parse('2027-01-05T20:00:00Z');
const AFTER = Date.parse('2027-01-05T22:30:00Z');

describe('jusqu’à quand on prend un billet', () => {
  it('se dit avant et pendant, selon qu’on peut venir en cours de route', () => {
    const lesson = weekSession();
    const party = weekSession({ sellsAfterStart: true });
    expect(saleLabel(lesson, BEFORE)).toBe('Billets jusqu’au début');
    expect(saleLabel(party, BEFORE)).toBe('Billets jusqu’à la fin');
    expect(saleLabel(lesson, DURING)).toBe('En cours, vente arrêtée');
    expect(saleLabel(party, DURING)).toBe('En cours, billets encore en vente');
  });

  it('ne se dit ni fini, ni complet, ni hors ligne', () => {
    expect(isOver(weekSession(), AFTER)).toBe(true);
    expect(saleLabel(weekSession({ sellsAfterStart: true }), AFTER)).toBeNull();
    expect(isFull(weekSession({ soldOut: true }))).toBe(true);
    expect(saleLabel(weekSession({ soldOut: true }), BEFORE)).toBeNull();
    expect(saleLabel(weekSession({ taken: 120 }), BEFORE)).toBeNull();
    expect(saleLabel(weekSession({ status: 'draft' }), BEFORE)).toBeNull();
  });
});
