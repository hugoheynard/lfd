import { signal } from '@angular/core';
import { describe, expect, it } from 'vitest';

import { AT_WAREHOUSE } from '../../__tests__/stock-fixture';
import { WriteOffDraft } from './write-off-draft';

const { sku } = AT_WAREHOUSE;
const BINS = [
  { id: 'bin_a', code: 'A-03-2' },
  { id: 'bin_g', code: 'GENERAL' },
];

function draft(): WriteOffDraft {
  return new WriteOffDraft(signal(BINS), signal([AT_WAREHOUSE]));
}

describe('WriteOffDraft', () => {
  it('au scan : une adresse, puis ses pièces ; un article n’a qu’une ligne par adresse', () => {
    const loss = draft();
    for (const code of ['general', sku, sku.toLowerCase(), 'A-03-2', sku]) {
      loss.scan(code);
      expect(loss.verdict()?.tone, code).toBe('accepted');
    }
    expect(loss.lines().map(({ bin, quantity }) => [bin.code, quantity])).toEqual([
      ['GENERAL', 2],
      ['A-03-2', 1],
    ]);
    expect(loss.pieces()).toBe(3);
  });

  it('ne perd pas plus que ce que l’adresse tient, liste comprise', () => {
    const loss = draft();
    loss.scan('GENERAL');
    expect(loss.put(sku, 2)).toBe(true);
    expect(loss.put(sku, 2)).toBe(false);
    expect(loss.verdict()?.message).toContain('Il ne reste que 1 pièce');
    expect(loss.skuOptions()[0]?.label).toBe(`${sku} — 1 pièce`);
  });

  it('sans adresse, dit quoi faire ; un code-barres reste à chercher', () => {
    const loss = draft();
    loss.scan(sku);
    expect(loss.verdict()?.message).toContain('l’adresse');
    expect(loss.scan('3760123456789')).toBe(false);
    expect(loss.lines()).toEqual([]);
  });
});
