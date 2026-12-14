import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { productView, variantView } from '../__tests__/product-fixture';
import { vocabulariesView } from '../__tests__/vocabularies-fixture';
import { ProductPreview } from './product-preview';

async function render(product = productView()) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ imports: [ProductPreview] });
  const fixture = TestBed.createComponent(ProductPreview);
  fixture.componentRef.setInput('data', { product, vocabularies: vocabulariesView() });
  fixture.detectChanges();
  await fixture.whenStable();
  return { fixture, root: fixture.nativeElement as HTMLElement };
}

describe('ProductPreview', () => {
  it('dit qu’un brouillon n’est pas visible en boutique', async () => {
    const { root } = await render();
    expect(root.querySelector('[data-draft]')?.textContent).toContain(
      'Brouillon — non visible en boutique',
    );
  });

  it('montre le prix « à partir de », les couleurs en vente et leurs tailles', async () => {
    const { root } = await render(
      productView({
        status: 'published',
        variants: [variantView(), variantView({ id: 'v_s', sizeId: 's_s', priceCents: 1990 })],
      }),
    );
    expect(root.querySelector('[data-draft]')).toBeNull();
    expect(root.querySelector('[data-price]')?.textContent).toContain('À partir de');
    expect(root.querySelectorAll('[data-colour]')).toHaveLength(1);
    expect(root.querySelector('[data-sizes]')?.textContent).toContain('S · M');
  });

  it('dit qu’aucune déclinaison n’est en vente sans prix', async () => {
    const { root } = await render(productView({ variants: [variantView({ priceCents: null })] }));
    expect(root.querySelector('[data-price]')?.textContent).toContain('Aucune déclinaison');
  });
});
