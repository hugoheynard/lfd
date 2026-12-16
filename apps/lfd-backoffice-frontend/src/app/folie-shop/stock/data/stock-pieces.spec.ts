import { describe, expect, it } from 'vitest';

import { AT_WAREHOUSE } from '../__tests__/stock-fixture';
import { skuOptions } from './stock-pieces';

describe('skuOptions', () => {
  it('ne propose pas un kit monté à la vente : ses pièces sont celles de ses composants', () => {
    const kit = { ...AT_WAREHOUSE, sku: 'FS-DUO', computed: true };
    expect(skuOptions([AT_WAREHOUSE, kit]).map(({ value }) => value)).toEqual([AT_WAREHOUSE.sku]);
  });
});
