import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { DraftFolieShopProductPayload, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { CategoriesService } from '../data/categories.service';
import { ColoursService } from '../data/colours.service';
import { ProductsService } from '../data/products.service';
import { SizeChartsService } from '../data/size-charts.service';
import { ProductsPage } from './products-page';

async function render() {
  const sent: DraftFolieShopProductPayload[] = [];
  const list = vi.fn(async () => [
    {
      id: 'p_mug',
      code: 'FS-MUG',
      name: { fr: 'Mug Folie' },
      categoryId: 'cat_mugs',
      status: 'draft' as const,
      variantCount: 1,
    },
  ]);
  const charts = vi.fn(async () => []);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [ProductsPage],
    providers: [
      provideRouter([]),
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission) => p.startsWith('folie_shop_catalogue') },
      },
      { provide: NotifyService, useValue: { success: vi.fn(), error: vi.fn(), refused: vi.fn() } },
      {
        provide: ProductsService,
        useValue: {
          list,
          draft: async (payload: DraftFolieShopProductPayload) => {
            sent.push(payload);
            return { id: 'p_new' };
          },
        },
      },
      {
        provide: CategoriesService,
        useValue: {
          tree: async () => [
            {
              id: 'cat_mugs',
              name: { fr: 'Mugs' },
              parentId: null,
              slug: 'mugs',
              formerSlugs: [],
              rank: 0,
              template: { requiredAxes: [], requiresComposition: false, defaultParcel: null },
              seo: { title: null, description: null },
              status: 'active',
              children: [],
            },
          ],
        },
      },
      { provide: SizeChartsService, useValue: { list: charts } },
      { provide: ColoursService, useValue: { list: vi.fn(async () => []) } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(ProductsPage);
  await fixture.whenStable();
  return { fixture, page: fixture.componentInstance, list, charts, sent, navigate };
}

describe('ProductsPage', () => {
  it('liste les brouillons, nomme la catégorie, et refiltre par catégorie', async () => {
    const { fixture, page, list, charts } = await render();
    expect(list).toHaveBeenCalledWith('draft', null);
    expect(charts).not.toHaveBeenCalled();
    fixture.detectChanges();
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Mugs');

    await page.filterCategory('cat_mugs');
    expect(list).toHaveBeenLastCalledWith('draft', 'cat_mugs');
  });

  it('crée un goodie sans axe, et un t-shirt avec ses axes', async () => {
    const { page, sent, navigate } = await render();
    page.draftName.set(' Mug ');
    page.draftCategory.set('cat_mugs');
    await page.draft();
    page.draftName.set('T-shirt');
    page.draftCategory.set('cat_mugs');
    page.draftChart.set('sc_adult');
    page.draftFormats.set('30 cl, ');
    await page.draft();

    expect(sent).toEqual([
      { name: { fr: 'Mug' }, categoryId: 'cat_mugs' },
      {
        name: { fr: 'T-shirt' },
        categoryId: 'cat_mugs',
        axes: { sizeChartId: 'sc_adult', colourIds: [], formats: [{ label: { fr: '30 cl' } }] },
      },
    ]);
    expect(navigate).toHaveBeenCalledWith(['/folie-shop/produits', 'p_new']);
  });
});
