import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../notify.service';
import { variantView } from '../__tests__/product-fixture';
import { ProductsService } from '../data/products.service';
import { supplierReferenceOf, VariantDetailsCard } from './variant-details-card';

async function render(variant = variantView()) {
  const api = {
    changePrices: vi.fn(async () => {}),
    setPackage: vi.fn(async () => {}),
    discontinue: vi.fn(async () => {
      throw new Error('refusé');
    }),
  };
  const notify = { success: vi.fn(), refused: vi.fn() };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: ProductsService, useValue: api },
      { provide: NotifyService, useValue: notify },
    ],
  });
  const fixture = TestBed.createComponent(VariantDetailsCard);
  fixture.componentRef.setInput('productId', 'p_tshirt');
  fixture.componentRef.setInput('variant', variant);
  fixture.componentRef.setInput('label', 'M · Noir');
  fixture.componentRef.setInput('editable', true);
  await fixture.whenStable();
  let changed = 0;
  fixture.componentInstance.changed.subscribe(() => (changed += 1));
  return {
    card: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    api,
    notify,
    changed: () => changed,
  };
}

describe('supplierReferenceOf', () => {
  it('efface quand les deux champs sont vides', () => {
    expect(supplierReferenceOf(' ', '')).toBeNull();
    expect(supplierReferenceOf('Stanley', ' STTU755 ')).toEqual({
      supplier: 'Stanley',
      reference: 'STTU755',
    });
  });
});

describe('VariantDetailsCard', () => {
  it('reprend le prix en euros, et pose 0 € par la route en lot', async () => {
    const { card, api, changed } = await render();
    expect(card.price()).toBe('24,90');
    card.price.set('0');
    await card.submitPrice();
    expect(api.changePrices).toHaveBeenCalledWith('p_tshirt', {
      variantIds: ['v_m_noir'],
      priceCents: 0,
    });
    expect(changed()).toBe(1);
  });

  it('sans colis propre, reprend celui de la catégorie ; avec, exige les quatre mesures', async () => {
    const { card, api } = await render();
    await card.submitPackage();
    card.ownParcel.set(true);
    card.setParcelField('weightGrams', 180);
    await card.submitPackage();
    card.setParcelField('lengthMm', 300);
    card.setParcelField('widthMm', 200);
    card.setParcelField('heightMm', 20);
    await card.submitPackage();
    expect(api.setPackage.mock.calls).toEqual([
      ['p_tshirt', 'v_m_noir', null],
      ['p_tshirt', 'v_m_noir', { lengthMm: 300, widthMm: 200, heightMm: 20, weightGrams: 180 }],
    ]);
  });

  it('montre le refus, et fait relire le produit quand même', async () => {
    const { card, notify, changed } = await render();
    await card.discontinue();
    expect(notify.refused).toHaveBeenCalledTimes(1);
    expect(changed()).toBe(1);
  });

  it('ne propose de supprimer qu’une déclinaison arrêtée', async () => {
    expect((await render()).root.querySelector('[data-remove-variant]')).toBeNull();
    const { root } = await render(variantView({ status: 'discontinued' }));
    expect(root.querySelector('[data-remove-variant]')).not.toBeNull();
    expect(root.querySelector('[data-reactivate]')).not.toBeNull();
  });
});
