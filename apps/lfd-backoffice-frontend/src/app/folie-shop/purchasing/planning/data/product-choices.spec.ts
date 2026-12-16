import { describe, expect, it } from 'vitest';

import { directoryProduct } from '../../__tests__/directory-fixture';
import { productOptions, sizeSets } from './product-choices';

describe('productOptions', () => {
  it('montre le code quand deux noms se confondent, et dit « archivé » en mots', () => {
    const named = (id: string, fr: string, archived = false) => ({
      ...directoryProduct(id),
      ...{ name: { fr }, archived },
    });
    const options = productOptions([
      named('prd_1', 'Mug Noël'),
      named('prd_2', 'mug noël', true),
      named('prd_3', 'Mug été', true),
    ]);
    expect(options.map(({ label }) => label)).toEqual([
      'Mug Noël (Mugs), PRD_1',
      'mug noël (Mugs), PRD_2, archivé',
      'Mug été (Mugs), archivé',
    ]);
  });
});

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
