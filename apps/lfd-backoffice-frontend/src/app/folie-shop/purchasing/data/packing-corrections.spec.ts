import { describe, expect, it } from 'vitest';

import { correctionsOf, EMPTY_ROW_DRAFT } from './packing-corrections';

describe('correctionsOf', () => {
  it('n’envoie que les lignes corrigées, dans l’ordre du fichier', () => {
    const drafts = new Map([
      [9, { ...EMPTY_ROW_DRAFT, discarded: true }],
      [4, { ...EMPTY_ROW_DRAFT, sku: ' fs-a-m ' }],
      [5, { ...EMPTY_ROW_DRAFT, carton: '  ' }],
    ]);
    expect(correctionsOf(drafts)).toEqual([
      { line: 4, discarded: false, sku: 'FS-A-M', pieces: null, carton: null },
      { line: 9, discarded: true, sku: null, pieces: null, carton: null },
    ]);
  });
});
