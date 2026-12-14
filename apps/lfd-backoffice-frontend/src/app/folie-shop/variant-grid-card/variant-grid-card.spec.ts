import { TestBed } from '@angular/core/testing';
import type { GenerateFolieShopVariantsPayload } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { productView, sizeChartView } from '../__tests__/product-fixture';
import { VariantGridCard } from './variant-grid-card';

async function render() {
  const fixture = TestBed.createComponent(VariantGridCard);
  fixture.componentRef.setInput('product', productView());
  fixture.componentRef.setInput('chart', sizeChartView());
  fixture.componentRef.setInput('names', {
    sizes: new Map(),
    colours: new Map([['c_noir', 'Noir']]),
    formats: new Map(),
  });
  await fixture.whenStable();
  const sent: GenerateFolieShopVariantsPayload[] = [];
  fixture.componentInstance.generate.subscribe((payload) => sent.push(payload));
  return { card: fixture.componentInstance, root: fixture.nativeElement as HTMLElement, sent };
}

describe('VariantGridCard', () => {
  it('choisit tout sauf la taille retirée, et compte les combinaisons absentes', async () => {
    const { card, root, sent } = await render();
    expect(card.sizeIds()).toEqual(['s_s', 's_m', 's_l']);
    // 3 tailles × 2 couleurs, moins M / Noir déjà tenue.
    expect(root.querySelector('[data-generate]')?.textContent).toContain('Créer 5 déclinaisons');

    card.price.set('24,90');
    card.submit();
    expect(sent[0]).toEqual({
      sizeIds: ['s_s', 's_m', 's_l'],
      colourIds: ['c_noir', 'c_blanc'],
      formatIds: [],
      priceCents: 2490,
    });
  });

  it('ne génère pas sur un prix illisible', async () => {
    const { card, sent } = await render();
    card.price.set('24,999');
    card.submit();
    expect(sent).toEqual([]);
  });
});
