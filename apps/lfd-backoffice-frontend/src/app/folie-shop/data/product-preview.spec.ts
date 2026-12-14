import { describe, expect, it } from 'vitest';

import { productView, variantView } from '../__tests__/product-fixture';
import { vocabulariesView } from '../__tests__/vocabularies-fixture';
import { previewGallery, previewSizes, productPreview } from './product-preview';

const product = productView({
  variants: [
    variantView(),
    variantView({ id: 'v_l_noir', sizeId: 's_l', priceCents: 1990 }),
    variantView({ id: 'v_s_blanc', sizeId: 's_s', colourId: 'c_blanc', priceCents: null }),
    variantView({ id: 'v_s_noir', sizeId: 's_s', status: 'discontinued', priceCents: 990 }),
  ],
  garment: {
    composition: [
      { fibre: 'cotton', percent: 95 },
      { fibre: 'polyester', percent: 5 },
    ],
    careInstructions: ['wash_30', 'no_tumble'],
    traceability: null,
  },
  fitting: { fit: 'regular', model: { sizeId: 's_m', heightCm: 182 } },
  media: { gallery: ['g1', 'n1'], colours: [{ colourId: 'c_noir', images: ['n1', 'n2'] }] },
});

describe('productPreview', () => {
  it('ne montre que ce qui est en vente : prix « à partir de », couleurs', () => {
    const preview = productPreview(product, vocabulariesView());
    expect(preview.fromPriceCents).toBe(1990);
    expect(preview.colours).toEqual([{ id: 'c_noir', name: 'Noir', hex: '#000000' }]);
  });

  it('nomme la composition, l’entretien, la coupe et le mannequin', () => {
    const preview = productPreview(product, vocabulariesView());
    expect(preview.composition).toEqual(['95 % Coton', '5 % Polyester']);
    expect(preview.care).toEqual(['Lavage à 30 °C', 'Pas de sèche-linge']);
    expect(preview.fit).toBe('Droite');
    expect(preview.model).toBe('Le mannequin mesure 182 cm et porte la taille M.');
  });

  it('n’a pas de prix quand rien n’est en vente', () => {
    const empty = productView({ variants: [variantView({ priceCents: null })] });
    expect(productPreview(empty, vocabulariesView()).fromPriceCents).toBeNull();
  });
});

describe('previewGallery et previewSizes', () => {
  it('montre la galerie de la couleur, puis la générale sans doublon', () => {
    expect(previewGallery(product, 'c_noir')).toEqual(['n1', 'n2', 'g1']);
    expect(previewGallery(product, null)).toEqual(['g1', 'n1']);
  });

  it('range les tailles en vente de la couleur dans l’ordre de la grille', () => {
    expect(previewSizes(product, vocabulariesView(), 'c_noir')).toEqual(['M', 'L']);
    expect(previewSizes(product, vocabulariesView(), 'c_blanc')).toEqual([]);
  });
});
