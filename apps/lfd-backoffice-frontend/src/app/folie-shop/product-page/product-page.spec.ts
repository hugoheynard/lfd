import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { productView } from '../__tests__/product-fixture';
import { vocabulariesView } from '../__tests__/vocabularies-fixture';
import { ProductsService } from '../data/products.service';
import { VocabulariesService } from '../data/vocabularies.service';
import { ProductPage } from './product-page';

async function render(product = productView()) {
  const products = {
    one: vi.fn(async () => product),
    changePrices: vi.fn(async () => {}),
    discontinue: vi.fn(async () => {}),
  };
  const read = vi.fn(async () => vocabulariesView());
  const panels = { open: vi.fn() };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [ProductPage],
    providers: [
      provideRouter([]),
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission) => p.startsWith('folie_shop_catalogue') },
      },
      { provide: NotifyService, useValue: { success: vi.fn(), error: vi.fn(), refused: vi.fn() } },
      { provide: ProductsService, useValue: products },
      { provide: VocabulariesService, useValue: { read } },
      { provide: FoldPanelHostService, useValue: panels },
    ],
  });
  const fixture = TestBed.createComponent(ProductPage);
  fixture.componentRef.setInput('id', 'p_tshirt');
  await fixture.whenStable();
  return { fixture, page: fixture.componentInstance, products, read, panels };
}

describe('ProductPage', () => {
  it('ouvre l’aperçu sur ce que la fiche a déjà lu, sans appel de plus', async () => {
    const { page, products, read, panels } = await render();
    page.openPreview();
    expect(panels.open).toHaveBeenCalledTimes(1);
    expect(panels.open.mock.calls[0]?.[1]).toMatchObject({
      data: { product: { id: 'p_tshirt' }, vocabularies: { colours: [{ id: 'c_noir' }] } },
    });
    expect(products.one).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('s’ouvre en deux appels : le produit et les vocabulaires', async () => {
    const { fixture, products, read } = await render();
    const root = fixture.nativeElement as HTMLElement;
    expect(products.one).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledTimes(1);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(root.textContent).toContain('M · Noir');
    expect(root.textContent).toContain('Galerie générale');
    expect(root.textContent).toContain('Galerie « Noir »');
  });

  it('relit le produit seul après le geste d’une carte', async () => {
    const { page, products, read } = await render();
    await page.productChanged();
    expect(products.one).toHaveBeenCalledTimes(2);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('propose d’archiver un produit en ligne seulement une fois dépublié', async () => {
    const { fixture } = await render(productView({ status: 'published' }));
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await fixture.whenStable();
    expect(root.querySelector('[data-unpublish]')).not.toBeNull();
    expect(root.textContent).toContain('dépubliez-le d’abord');
  });

  it('relit le produit après un geste de la déclinaison ouverte, et la ferme si elle a disparu', async () => {
    const { page, products } = await render();
    page.openVariantId.set('v_gone');
    await page.variantChanged();
    expect(products.one).toHaveBeenCalledTimes(2);
    expect(page.openVariantId()).toBeNull();
  });

  it('pose un prix en lot par la route en lot', async () => {
    const { page, products } = await render();
    await page.changePrices({ variantIds: ['v_m_noir'], priceCents: 1990 });
    expect(products.changePrices).toHaveBeenCalledWith('p_tshirt', {
      variantIds: ['v_m_noir'],
      priceCents: 1990,
    });
  });
});
