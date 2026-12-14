import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../notify.service';
import { vocabulariesView } from '../__tests__/vocabularies-fixture';
import { ProductsService } from '../data/products.service';
import { garmentDraftOf, garmentPayloadOf, ProductGarmentCard } from './product-garment-card';

const vocabulary = vocabulariesView().garment;

describe('garmentPayloadOf', () => {
  it('tait ce qui n’est pas dit, et garde un symbole par famille dans l’ordre de l’étiquette', () => {
    const draft = garmentDraftOf(
      { composition: null, careInstructions: ['no_tumble', 'wash_30'], traceability: null },
      vocabulary,
    );
    expect(garmentPayloadOf(draft, vocabulary)).toEqual({
      composition: null,
      careInstructions: ['wash_30', 'no_tumble'],
      traceability: null,
    });
  });

  it('attend que chaque ligne ait sa fibre et sa part', () => {
    const draft = garmentDraftOf(
      { composition: null, careInstructions: [], traceability: null },
      vocabulary,
    );
    const incomplete = { ...draft, composition: [{ fibre: 'cotton', percent: null }] };
    expect(garmentPayloadOf(incomplete, vocabulary)).toBeNull();
    const complete = {
      ...draft,
      composition: [{ fibre: 'cotton', percent: 100 }],
      makingCountry: 'PT',
    };
    expect(garmentPayloadOf(complete, vocabulary)).toEqual({
      composition: [{ fibre: 'cotton', percent: 100 }],
      careInstructions: [],
      traceability: {
        weavingCountry: null,
        dyeingCountry: null,
        makingCountry: 'PT',
        recycledPercent: null,
      },
    });
  });
});

describe('ProductGarmentCard', () => {
  it('enregistre la fiche entière, puis demande la relecture même refusée', async () => {
    const setGarment = vi.fn(async () => {
      throw new Error('refusé');
    });
    const notify = { success: vi.fn(), refused: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: ProductsService, useValue: { setGarment } },
        { provide: NotifyService, useValue: notify },
      ],
    });
    const fixture = TestBed.createComponent(ProductGarmentCard);
    fixture.componentRef.setInput('productId', 'p_tshirt');
    fixture.componentRef.setInput('garment', {
      composition: null,
      careInstructions: [],
      traceability: null,
    });
    fixture.componentRef.setInput('vocabulary', vocabulary);
    fixture.componentRef.setInput('editable', true);
    await fixture.whenStable();
    const card = fixture.componentInstance;
    let changed = 0;
    card.changed.subscribe(() => (changed += 1));

    card.addRow();
    card.setRow(0, { fibre: 'cotton', percent: 100 });
    card.setCare('washing', 'wash_30');
    await card.save();

    expect(setGarment).toHaveBeenCalledWith('p_tshirt', {
      composition: [{ fibre: 'cotton', percent: 100 }],
      careInstructions: ['wash_30'],
      traceability: null,
    });
    expect(notify.refused).toHaveBeenCalled();
    expect(changed).toBe(1);
  });
});
