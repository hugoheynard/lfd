import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { DraftFolieShopProductPayload, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { vocabulariesView } from '../__tests__/vocabularies-fixture';
import { ListingService } from '../data/listing.service';
import { ProductsService } from '../data/products.service';
import { VocabulariesService } from '../data/vocabularies.service';
import { ProductsPage } from './products-page';

async function render() {
  const sent: DraftFolieShopProductPayload[] = [];
  const list = vi.fn(async () => [
    {
      id: 'p_mug',
      code: 'FS-MUG',
      name: { fr: 'Mug Folie' },
      categoryId: 'cat_mugs',
      categoryName: { fr: 'Mugs' },
      status: 'draft' as const,
      variantCount: 1,
    },
  ]);
  const read = vi.fn(async () => vocabulariesView());
  const rebuild = vi.fn(async () => {});
  const notify = { success: vi.fn(), error: vi.fn(), refused: vi.fn() };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [ProductsPage],
    providers: [
      provideRouter([]),
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission) => p.startsWith('folie_shop_catalogue') },
      },
      { provide: NotifyService, useValue: notify },
      { provide: ListingService, useValue: { rebuild } },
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
      { provide: VocabulariesService, useValue: { read } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(ProductsPage);
  await fixture.whenStable();
  return { fixture, page: fixture.componentInstance, list, read, sent, navigate, rebuild, notify };
}

describe('ProductsPage', () => {
  it('reconstruit la vitrine sur confirmation, le dit, et ferme la confirmation', async () => {
    const { page, rebuild, notify } = await render();
    page.rebuildOpen.set(true);
    await page.rebuild();
    expect(rebuild).toHaveBeenCalledTimes(1);
    expect(notify.success).toHaveBeenCalledWith(
      'Vitrine reconstruite à partir des produits en ligne.',
    );
    expect(page.rebuildOpen()).toBe(false);
  });

  it('s’ouvre en deux appels, nomme la catégorie, et refiltre sans relire les vocabulaires', async () => {
    const { fixture, page, list, read } = await render();
    expect(list).toHaveBeenCalledWith('draft', null);
    expect(read).toHaveBeenCalledTimes(1);
    fixture.detectChanges();
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Mugs');

    await page.filterCategory('cat_mugs');
    expect(list).toHaveBeenLastCalledWith('draft', 'cat_mugs');
    expect(read).toHaveBeenCalledTimes(1);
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
