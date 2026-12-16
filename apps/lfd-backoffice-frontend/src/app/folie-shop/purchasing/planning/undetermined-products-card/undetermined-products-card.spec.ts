import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { UndeterminedProductsCard } from './undetermined-products-card';

describe('UndeterminedProductsCard', () => {
  it('dit le manque de chaque produit, et mène à la saison', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(UndeterminedProductsCard);
    fixture.componentRef.setInput('seasonId', 'sea_1');
    fixture.componentRef.setInput('products', [
      { productId: 'prd_1', productName: { fr: 'T-shirt Folie' }, missing: 'target' },
      { productId: 'prd_2', productName: null, missing: 'product' },
    ]);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('Il manque la quantité visée.');
    expect(root.textContent).toContain('Supprimé du catalogue');
    expect(root.querySelector('[data-season]')?.getAttribute('href')).toBe(
      '/folie-shop/achats/saisons/sea_1',
    );
  });
});
