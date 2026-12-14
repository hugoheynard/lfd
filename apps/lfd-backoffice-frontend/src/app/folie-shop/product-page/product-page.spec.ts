import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { productView, sizeChartView } from '../__tests__/product-fixture';
import { CategoriesService } from '../data/categories.service';
import { ColoursService } from '../data/colours.service';
import { ProductsService } from '../data/products.service';
import { SizeChartsService } from '../data/size-charts.service';
import { ProductPage } from './product-page';

async function render() {
  const products = {
    one: vi.fn(async () => productView()),
    changePrices: vi.fn(async () => {}),
    discontinue: vi.fn(async () => {}),
  };
  const tree = vi.fn(async () => []);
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
      { provide: CategoriesService, useValue: { tree } },
      { provide: SizeChartsService, useValue: { list: vi.fn(async () => [sizeChartView()]) } },
      {
        provide: ColoursService,
        useValue: {
          list: vi.fn(async () => [
            { id: 'c_noir', name: { fr: 'Noir' }, hex: '#000000', status: 'active' },
          ]),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(ProductPage);
  fixture.componentRef.setInput('id', 'p_tshirt');
  await fixture.whenStable();
  return { fixture, page: fixture.componentInstance, products, tree };
}

describe('ProductPage', () => {
  it('s’ouvre en trois appels, sans lire l’arbre des catégories', async () => {
    const { fixture, products, tree } = await render();
    const root = fixture.nativeElement as HTMLElement;
    expect(products.one).toHaveBeenCalledTimes(1);
    expect(TestBed.inject(SizeChartsService).list).toHaveBeenCalledWith('active');
    expect(TestBed.inject(ColoursService).list).toHaveBeenCalledWith('active');
    expect(tree).not.toHaveBeenCalled();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(root.textContent).toContain('M · Noir');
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
