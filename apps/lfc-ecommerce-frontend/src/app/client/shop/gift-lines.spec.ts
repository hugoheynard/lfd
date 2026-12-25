import { describe, expect, it } from 'vitest';

import { giftsIn, withoutGifts } from './gift-lines';

describe('les lignes offertes', () => {
  const lines = [{ sku: 'GAL-001' }, { sku: 'CID-001', gift: true as const }];

  it('se séparent de ce que le client a demandé', () => {
    expect(withoutGifts(lines).map((line) => line.sku)).toEqual(['GAL-001']);
    expect(giftsIn(lines).map((line) => line.sku)).toEqual(['CID-001']);
  });
});
