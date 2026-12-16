import { describe, expect, it } from 'vitest';

import { inBatches } from './in-batches';

describe('inBatches', () => {
  it('découpe, garde l’ordre, et n’appelle rien sans identifiant', async () => {
    const sizes: number[] = [];
    const read = (batch: readonly string[]): Promise<readonly string[]> => {
      sizes.push(batch.length);
      return Promise.resolve(batch);
    };
    const ids = Array.from({ length: 250 }, (_, index) => `o${String(index)}`);
    expect(await inBatches(ids, read)).toEqual(ids);
    expect(sizes).toEqual([100, 100, 50]);
    expect(await inBatches([], read)).toEqual([]);
    expect(sizes).toHaveLength(3);
  });
});
