import { describe, expect, it } from 'vitest';

import { directoryProduct } from '../../__tests__/directory-fixture';
import { sizeSets } from './product-choices';

describe('sizeSets', () => {
  it('propose chaque jeu de tailles une fois, et seulement ceux de la catégorie', () => {
    const products = [
      directoryProduct('prd_1', ['S', 'M']),
      directoryProduct('prd_2', ['S', 'M']),
      directoryProduct('prd_mug'),
      { ...directoryProduct('prd_cap', ['U']), category: { id: 'cat_caps', name: { fr: 'C' } } },
    ];
    expect(sizeSets(products, 'cat_mugs')).toEqual([
      { key: 'S, M', label: 'S, M (comme prd_1)', sizes: ['S', 'M'] },
    ]);
  });
});
