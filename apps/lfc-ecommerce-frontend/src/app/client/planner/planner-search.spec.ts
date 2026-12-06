import { searchProducts, SEARCH_MAX_RESULTS } from './planner-search';

const ITEMS = [
  { sku: 'VIE-001', name: 'Croissant' },
  { sku: 'VIE-002', name: 'Pain au chocolat' },
  { sku: 'PAT-010', name: 'Éclair café' },
];

describe('searchProducts', () => {
  it('ignore les accents et la casse', () => {
    expect(searchProducts(ITEMS, 'ECLAIR').map((item) => item.sku)).toEqual(['PAT-010']);
    expect(searchProducts(ITEMS, 'cafe').map((item) => item.sku)).toEqual(['PAT-010']);
  });

  it('cherche aussi par SKU', () => {
    expect(searchProducts(ITEMS, 'vie-00').map((item) => item.sku)).toEqual(['VIE-001', 'VIE-002']);
  });

  it('attend deux caractères', () => {
    expect(searchProducts(ITEMS, 'c')).toEqual([]);
    expect(searchProducts(ITEMS, '  ')).toEqual([]);
  });

  it('ne rend pas plus de huit produits', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ sku: `S-${i}`, name: `Pain ${i}` }));
    expect(searchProducts(many, 'pain')).toHaveLength(SEARCH_MAX_RESULTS);
  });
});
