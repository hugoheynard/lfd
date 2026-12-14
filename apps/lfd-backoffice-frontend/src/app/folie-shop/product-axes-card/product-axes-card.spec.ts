import { TestBed } from '@angular/core/testing';
import type { DeclareFolieShopProductAxesPayload } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { productView, sizeChartView } from '../__tests__/product-fixture';
import { ProductAxesCard } from './product-axes-card';

async function render() {
  const fixture = TestBed.createComponent(ProductAxesCard);
  fixture.componentRef.setInput(
    'product',
    productView({
      axes: {
        sizeChartId: 'sc_adult',
        colourIds: ['c_noir'],
        formats: [{ id: 'f_30', label: { fr: '30 cl', en: '30 cl' } }],
      },
    }),
  );
  fixture.componentRef.setInput('charts', [sizeChartView()]);
  fixture.componentRef.setInput('colours', []);
  fixture.componentRef.setInput('editable', true);
  await fixture.whenStable();
  const sent: DeclareFolieShopProductAxesPayload[] = [];
  fixture.componentInstance.save.subscribe((payload) => sent.push(payload));
  return { card: fixture.componentInstance, sent };
}

describe('ProductAxesCard', () => {
  it('garde l’id et les traductions d’un format, ajoute un neuf sans id', async () => {
    const { card, sent } = await render();
    card.newFormat.set(' 45 cl ');
    card.addFormat();
    card.setColours(['c_noir', 'c_blanc']);
    card.submit();

    expect(sent[0]).toEqual({
      sizeChartId: 'sc_adult',
      colourIds: ['c_noir', 'c_blanc'],
      formats: [{ id: 'f_30', label: { fr: '30 cl', en: '30 cl' } }, { label: { fr: '45 cl' } }],
    });
  });

  it('retire la grille et un format', async () => {
    const { card, sent } = await render();
    card.setChart(null);
    card.removeFormat(0);
    card.submit();
    expect(sent[0]).toEqual({ sizeChartId: null, colourIds: ['c_noir'], formats: [] });
  });
});
