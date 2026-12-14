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

  it('ne lit l’arbre des catégories qu’au geste', async () => {
    const { fixture, card, root } = await render();
    let asked = 0;
    card.loadCategories.subscribe(() => (asked += 1));
    expect(root.querySelector('[data-category]')).toBeNull();
    root.querySelector<HTMLButtonElement>('[data-load-categories]')?.click();
    expect(asked).toBe(1);

    fixture.componentRef.setInput('categories', [{ value: 'cat_mugs', label: 'Mugs' }]);
    await fixture.whenStable();
    expect(root.querySelector('[data-category]')).not.toBeNull();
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
