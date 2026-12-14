import { TestBed } from '@angular/core/testing';
import type { ChangeFolieShopVariantPricesPayload } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { productView, variantView } from '../__tests__/product-fixture';
import { ProductVariantsCard } from './product-variants-card';

async function render() {
  const fixture = TestBed.createComponent(ProductVariantsCard);
  fixture.componentRef.setInput(
    'product',
    productView({
      variants: [
        variantView({ lowestPriceCents30d: 1990 }),
        variantView({ id: 'v_l_noir', sku: 'FS-K7M3QT-L-02', sizeId: 's_l', priceCents: null }),
      ],
    }),
  );
  fixture.componentRef.setInput('names', {
    sizes: new Map([
      ['s_m', 'M'],
      ['s_l', 'L'],
    ]),
    colours: new Map([['c_noir', 'Noir']]),
    formats: new Map(),
  });
  fixture.componentRef.setInput('editable', true);
  await fixture.whenStable();
  const sent: ChangeFolieShopVariantPricesPayload[] = [];
  fixture.componentInstance.changePrices.subscribe((payload) => sent.push(payload));
  return { card: fixture.componentInstance, root: fixture.nativeElement as HTMLElement, sent };
}

describe('ProductVariantsCard', () => {
  it('nomme chaque déclinaison, marque celle par défaut, dit l’absence de prix', async () => {
    const { root } = await render();
    expect(root.textContent).toContain('M · Noir (par défaut)');
    expect(root.textContent).toContain('Sans prix');
  });

  it('montre le prix le plus bas des 30 jours, et un tiret sans prix posé', async () => {
    const { root } = await render();
    expect(root.textContent).toContain('Prix le plus bas sur 30 jours');
    expect(root.textContent).toContain('19,90');
  });

  it('pose un prix sur les déclinaisons cochées, en un geste', async () => {
    const { card, sent } = await render();
    card.batchPrice.set('19,90');
    card.submitBatch();
    expect(sent).toEqual([]);

    card.selected.set(new Set(['v_m_noir', 'v_l_noir']));
    card.submitBatch();
    expect(sent).toEqual([{ variantIds: ['v_m_noir', 'v_l_noir'], priceCents: 1990 }]);
  });
});
