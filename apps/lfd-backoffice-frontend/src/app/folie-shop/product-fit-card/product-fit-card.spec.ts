import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../notify.service';
import { productView, sizeChartView } from '../__tests__/product-fixture';
import { vocabulariesView } from '../__tests__/vocabularies-fixture';
import { ProductsService } from '../data/products.service';
import { fitPayloadOf, ProductFitCard } from './product-fit-card';

describe('fitPayloadOf', () => {
  it('refuse un mannequin dit à moitié, efface un mannequin vide', () => {
    expect(fitPayloadOf('regular', 's_m', null)).toBeNull();
    expect(fitPayloadOf(null, null, 180)).toBeNull();
    expect(fitPayloadOf('regular', null, null)).toEqual({ fit: 'regular', model: null });
    expect(fitPayloadOf(null, 's_m', 182)).toEqual({
      fit: null,
      model: { sizeId: 's_m', heightCm: 182 },
    });
  });
});

describe('ProductFitCard', () => {
  it('ne propose que les tailles en service de la grille, et enregistre la coupe', async () => {
    const setFit = vi.fn(async () => {});
    TestBed.configureTestingModule({
      providers: [
        { provide: ProductsService, useValue: { setFit } },
        { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(ProductFitCard);
    fixture.componentRef.setInput('product', productView());
    fixture.componentRef.setInput('chart', sizeChartView());
    fixture.componentRef.setInput('vocabulary', vocabulariesView().garment);
    fixture.componentRef.setInput('editable', true);
    await fixture.whenStable();
    const card = fixture.componentInstance;

    expect(card['sizeOptions']().map((o) => o.label)).toEqual(['S', 'M', 'L']);
    card.fit.set('regular');
    card.sizeId.set('s_m');
    card.heightCm.set(182);
    await card.save();
    expect(setFit).toHaveBeenCalledWith('p_tshirt', {
      fit: 'regular',
      model: { sizeId: 's_m', heightCm: 182 },
    });
  });
});
