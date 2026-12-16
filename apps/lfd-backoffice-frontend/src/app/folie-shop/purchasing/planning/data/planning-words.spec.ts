import { describe, expect, it } from 'vitest';

import { PROPOSED } from '../__tests__/planning-fixture';
import { needWhyLabel, shareLabel, velocityLabel, weeksLabel } from './planning-words';

describe('velocityLabel', () => {
  it('ne confond pas « pas encore connu », « rien vendu » et « très lent »', () => {
    expect(velocityLabel(null)).toBe('Pas encore connu');
    expect(velocityLabel(0)).toBe('Aucune vente');
    expect(velocityLabel(0.02)).toBe('Moins de 0,1');
    expect(velocityLabel(2.54)).toBe('2,5');
  });
});

describe('shareLabel', () => {
  it('sans rien reçu, il n’y a pas de part', () => {
    expect(shareLabel(null)).toBe('Rien reçu');
    expect(shareLabel(0)).toBe('0 %');
    expect(shareLabel(463)).toBe('46,3 %');
    expect(shareLabel(1_120)).toBe('112 %');
  });
});

describe('weeksLabel', () => {
  it('s’accorde', () => {
    expect([1, 1.5, 2].map(weeksLabel)).toEqual(['1 semaine', '1,5 semaine', '2 semaines']);
  });
});

describe('needWhyLabel', () => {
  it('sans fournisseur connu, dit que son délai n’est pas compté', () => {
    const [line] = PROPOSED.lines;
    const basis = line?.basis?.kind === 'permanent' ? { ...line.basis, leadDays: null } : null;
    expect(line === undefined ? '' : needWhyLabel({ ...line, basis })).toContain(
      '8 semaines à couvrir, sans le délai du fournisseur',
    );
  });
});
