import { describe, expect, it } from 'vitest';

import { AT_WAREHOUSE } from '../../__tests__/stock-fixture';
import { TEE } from '../../value/__tests__/value-fixture';
import { articleChoices, levelsProblem, productChoices } from './rule-choices';

const STOCK = [
  { ...AT_WAREHOUSE, sku: 'FS-A-M', article: TEE },
  { ...AT_WAREHOUSE, sku: 'FS-Z', article: null },
];
const WITHOUT = [
  {
    sku: 'FS-A-L',
    productId: 'prd_tee',
    productName: { fr: 'T-shirt Folie' },
    productPublished: true,
  },
  { sku: 'FS-B-S', productId: 'prd_cap', productName: { fr: 'Casquette' }, productPublished: true },
];

describe('les choix d’un seuil', () => {
  it('propose aussi les articles sans une pièce', () => {
    expect(articleChoices(STOCK, WITHOUT).map(({ value }) => value)).toEqual([
      'FS-A-L',
      'FS-A-M',
      'FS-B-S',
      'FS-Z',
    ]);
  });

  it('un produit paraît une fois, et un article inconnu du catalogue n’en donne pas', () => {
    expect(productChoices(STOCK, WITHOUT)).toEqual([
      { value: 'prd_cap', label: 'Casquette' },
      { value: 'prd_tee', label: 'T-shirt Folie' },
    ]);
  });
});

describe('levelsProblem', () => {
  it('refuse un minimum au-dessus de la cible et les demi-pièces, pas l’égalité', () => {
    expect(levelsProblem(6, 5)).toContain('La cible');
    expect(levelsProblem(1.5, 5)).toContain('entiers');
    expect(levelsProblem(5, 5)).toBeNull();
    expect(levelsProblem(null, 5)).toBeNull();
  });
});
