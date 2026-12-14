import type { FolieShopVariantView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { missingCombinations, variantLabel, type AxisNames } from './variant-grid';

function variant(sizeId: string | null, colourId: string | null): FolieShopVariantView {
  return {
    id: `${sizeId}-${colourId}`,
    sku: 'FS-X',
    sizeId,
    colourId,
    formatId: null,
    priceCents: null,
    status: 'active',
    parcel: null,
    effectiveParcel: null,
    gtin: null,
    supplierReference: null,
    lowestPriceCents30d: null,
  };
}

const NAMES: AxisNames = {
  sizes: new Map([['s_m', 'M']]),
  colours: new Map([['c_noir', 'Noir']]),
  formats: new Map(),
};

describe('variantLabel', () => {
  it('nomme chaque axe, et dit une valeur hors des listes', () => {
    expect(variantLabel(variant('s_m', 'c_noir'), NAMES)).toBe('M · Noir');
    expect(variantLabel(variant('s_m', 'c_old'), NAMES)).toBe('M · couleur archivée');
    expect(variantLabel(variant(null, null), NAMES)).toBe('Déclinaison unique');
  });
});

describe('missingCombinations', () => {
  it('croise les axes choisis et retire les combinaisons tenues', () => {
    const held = [variant('s', 'a'), { ...variant('m', 'a'), status: 'discontinued' as const }];
    expect(missingCombinations(held, ['s', 'm', 'l'], ['a', 'b'], [])).toBe(4);
  });

  it('ne crée rien sans valeur choisie', () => {
    expect(missingCombinations([], [], [], [])).toBe(0);
  });
});
