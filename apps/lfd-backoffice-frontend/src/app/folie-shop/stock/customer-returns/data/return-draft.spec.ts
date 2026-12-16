import { describe, expect, it } from 'vitest';

import { ReturnDraft } from './return-draft';

const piece = { sku: 'FS-A-M', quantity: 1, article: null };

describe('ReturnDraft', () => {
  it('additionne le même verdict, et sépare les autres', () => {
    const draft = new ReturnDraft();
    draft.put({ ...piece, verdict: 'restocked' });
    draft.put({ ...piece, verdict: 'damaged' });
    draft.put({ ...piece, verdict: 'restocked', quantity: 2 });
    expect(draft.lines().map(({ verdict, quantity }) => [verdict, quantity])).toEqual([
      ['restocked', 3],
      ['damaged', 1],
    ]);
    expect(draft.verdict()?.message).toContain('remise en vente : 3 pièces');
    draft.remove({ ...piece, verdict: 'restocked' });
    expect(draft.pieces()).toBe(1);
  });
});
