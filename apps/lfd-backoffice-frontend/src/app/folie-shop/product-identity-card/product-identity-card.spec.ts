import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { productView } from '../__tests__/product-fixture';
import { ProductIdentityCard, productionReferenceOf } from './product-identity-card';

describe('productionReferenceOf', () => {
  it('efface sur une référence vide, et tait un atelier vide', () => {
    expect(productionReferenceOf('  ', 'Atelier A')).toBeNull();
    expect(productionReferenceOf(' P-12 ', ' ')).toEqual({ reference: 'P-12', workshop: null });
  });
});

describe('ProductIdentityCard', () => {
  async function render() {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(ProductIdentityCard);
    fixture.componentRef.setInput('product', productView());
    fixture.componentRef.setInput('editable', true);
    await fixture.whenStable();
    return { fixture, card: fixture.componentInstance, root: fixture.nativeElement as HTMLElement };
  }

  it('nomme la catégorie du produit en lecture seule', async () => {
    const { fixture, root } = await render();
    fixture.componentRef.setInput('editable', false);
    await fixture.whenStable();
    expect(root.querySelector('[data-category]')).toBeNull();
    expect(root.querySelector('[data-category-name]')?.textContent).toContain('T-shirts');
  });

  it('déplace seulement vers une autre catégorie', async () => {
    const { card } = await render();
    const moved: string[] = [];
    card.move.subscribe((id) => moved.push(id));
    card.submitCategory();
    card.draftCategory.set('cat_mugs');
    card.submitCategory();
    expect(moved).toEqual(['cat_mugs']);
  });
});
