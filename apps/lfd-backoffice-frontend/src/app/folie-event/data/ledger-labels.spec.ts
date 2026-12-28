import { describe, expect, it } from 'vitest';

import { readyPiece } from '../__tests__/fixtures';
import { pieceAmount, pieceCount, pieceKind } from './ledger-labels';

/** `Intl` pose des espaces insécables : la comparaison les ramène à une espace simple. */
const plain = (text: string): string => text.replace(/\s/gu, ' ');

describe('les mots du journal', () => {
  it('écrit une facture en positif et un avoir en négatif, depuis les centimes', () => {
    expect(plain(pieceAmount(readyPiece('1')))).toBe('12,50 €');
    const creditNote = readyPiece('2', { kind: 'credit_note' });
    expect(plain(pieceAmount(creditNote))).toBe('-12,50 €');
    expect(pieceKind(creditNote)).toBe('Avoir');
    expect(plain(pieceAmount({ ...creditNote, totalTtcCents: 0 }))).toBe('0,00 €');
  });

  it('accorde le nombre de pièces', () => {
    expect([pieceCount(1), pieceCount(3)]).toEqual(['1 pièce', '3 pièces']);
  });
});
