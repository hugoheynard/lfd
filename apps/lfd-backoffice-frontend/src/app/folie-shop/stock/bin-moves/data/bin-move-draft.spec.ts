import { signal } from '@angular/core';
import { describe, expect, it } from 'vitest';

import { AT_WAREHOUSE } from '../../__tests__/stock-fixture';
import { BinMoveDraft } from './bin-move-draft';
import { moveOptions } from './bin-move-lines';

const { sku } = AT_WAREHOUSE;
const BINS = [
  { id: 'bin_a', code: 'A-03-2' },
  { id: 'bin_g', code: 'GENERAL' },
  { id: 'bin_c', code: 'C-01' },
];

function draft(): BinMoveDraft {
  return new BinMoveDraft(signal(BINS), signal([AT_WAREHOUSE]));
}

describe('BinMoveDraft', () => {
  it('se fait tout au scan : départ, arrivée, pièces, puis une autre arrivée', () => {
    const moves = draft();
    for (const code of ['general', 'A-03-2', sku, sku.toLowerCase(), 'C-01', sku]) {
      moves.scan(code);
      expect(moves.verdict()?.tone, code).toBe('accepted');
    }
    expect(moves.lines().map(({ to, quantity }) => [to.code, quantity])).toEqual([
      ['A-03-2', 2],
      ['C-01', 1],
    ]);
  });

  it('ne prend pas plus que ce que l’adresse tient, liste comprise', () => {
    const moves = draft();
    moves.scan('GENERAL');
    moves.scan('A-03-2');
    expect(moves.put(sku, 2)).toBe(true);
    expect(moves.put(sku, 2)).toBe(false);
    expect(moves.verdict()?.message).toContain('Il ne reste que 1 pièce');
    expect(moveOptions([AT_WAREHOUSE], moves.lines(), 'bin_g')[0]?.label).toBe(`${sku} — 1 pièce`);
  });

  it('sans adresses, ou devant un code-barres de fabricant, dit quoi faire', () => {
    const moves = draft();
    moves.scan(sku);
    expect(moves.verdict()?.message).toContain('deux adresses');
    moves.scan('3760123456789');
    expect(moves.verdict()?.message).toContain('étiquette de référence');
    moves.scan('GENERAL');
    moves.scan('GENERAL');
    expect(moves.verdict()?.tone).toBe('refused');
    expect(moves.lines()).toEqual([]);
  });
});
