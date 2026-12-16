import { describe, expect, it } from 'vitest';

import { minusLabel, signedLabel, signedPieces } from './signed-label';

describe('le signe d’un nombre', () => {
  /** Régression : « -4 » et « − 12 » se lisaient dans la même page. */
  it('n’écrit qu’un signe moins, et rien devant zéro', () => {
    expect(signedPieces(-4)).toBe('−\u00a04');
    expect(signedPieces(12)).toBe('+\u00a012');
    expect(signedPieces(0)).toBe('0');
    expect(signedLabel('5,00 €', -500n)).toBe('−\u00a05,00 €');
  });

  it('un montant qu’on possède ne porte pas de « + »', () => {
    expect(minusLabel('5,00 €', 500)).toBe('5,00 €');
    expect(minusLabel('5,00 €', -500)).toBe('−\u00a05,00 €');
  });
});
