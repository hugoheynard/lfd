import { describe, expect, it } from 'vitest';

import { articleName, skuFrom } from './article-name';

describe('articleName', () => {
  it('nomme le produit, sa taille et sa couleur, sans trou quand un axe manque', () => {
    const article = { productId: 'p', productName: { fr: 'T-shirt' }, sizeCode: 'M' };
    expect(articleName({ ...article, colourName: { fr: 'Noir' } })).toBe('T-shirt, M, Noir');
    expect(articleName({ ...article, sizeCode: null, colourName: null })).toBe('T-shirt');
    expect(articleName(null)).toBe('Inconnu du catalogue');
  });
});

describe('skuFrom', () => {
  it('reconnaît une référence, même en minuscules, et rien d’autre', () => {
    expect(skuFrom(' fs-k7-m ')).toBe('FS-K7-M');
    expect(skuFrom('3760123456789')).toBeNull();
    expect(skuFrom('FS-A B')).toBeNull();
  });
});
