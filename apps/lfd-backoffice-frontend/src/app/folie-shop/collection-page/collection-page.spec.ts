import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { FolieShopCollectionView, StaffPermission } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { CollectionsService } from '../data/collections.service';
import { ProductsService } from '../data/products.service';
import { CollectionPage } from './collection-page';

function collectionView(overrides: Partial<FolieShopCollectionView> = {}): FolieShopCollectionView {
  return {
    id: 'col_1',
    name: { fr: 'Nouveautés' },
    slug: 'nouveautes',
    formerSlugs: ['nouveau'],
    schedule: { startsAt: null, endsAt: null },
    coverUrl: null,
    status: 'active',
    seo: { title: null, description: null },
    products: [{ productId: 'p_a', name: { fr: 'T-shirt Folie' }, status: 'published' }],
    ...overrides,
  };
}

async function render(view = collectionView()) {
  const api = {
    one: vi.fn(async () => view),
    rename: vi.fn(async () => {}),
    changeSlug: vi.fn(async () => {}),
    setSeo: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
  };
  const list = vi.fn(async () => []);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [CollectionPage],
    providers: [
      provideRouter([]),
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission) => p.startsWith('folie_shop_catalogue') },
      },
      { provide: NotifyService, useValue: { success: vi.fn(), error: vi.fn(), refused: vi.fn() } },
      { provide: CollectionsService, useValue: api },
      { provide: ProductsService, useValue: { list } },
      { provide: FoldPanelHostService, useValue: { open: vi.fn() } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(CollectionPage);
  fixture.componentRef.setInput('id', 'col_1');
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, page: fixture.componentInstance, api, list, navigate };
}

describe('CollectionPage', () => {
  it('s’ouvre en un appel : la collection et ses produits', async () => {
    const { fixture, api, list } = await render();
    const text = (fixture.nativeElement as HTMLElement).textContent;
    expect(api.one).toHaveBeenCalledTimes(1);
    expect(list).not.toHaveBeenCalled();
    expect(text).toContain('T-shirt Folie');
    expect(text).toContain('Anciennes adresses : nouveau');
    expect(text).toContain('Visible maintenant');
  });

  it('renomme puis relit la collection', async () => {
    const { page, api } = await render();
    page.draftName.set({ fr: 'Capsule', en: '', it: '' });
    await page.rename();
    expect(api.rename).toHaveBeenCalledWith('col_1', { fr: 'Capsule' });
    expect(api.one).toHaveBeenCalledTimes(2);
  });

  it('efface un référencement vidé', async () => {
    const { page, api } = await render(
      collectionView({ seo: { title: { fr: 'Titre' }, description: null } }),
    );
    page.draftSeoTitle.set({ fr: '', en: '', it: '' });
    await page.setSeo();
    expect(api.setSeo).toHaveBeenCalledWith('col_1', { title: null, description: null });
  });

  it('ne propose aucun geste sur une collection archivée', async () => {
    const { fixture } = await render(collectionView({ status: 'archived' }));
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[data-archived]')).not.toBeNull();
    expect(root.querySelector('[data-rename]')).toBeNull();
    expect(root.querySelector('[data-restore]')).not.toBeNull();
  });

  it('supprime et revient à la liste', async () => {
    const { page, api, navigate } = await render(collectionView({ status: 'archived' }));
    await page.remove();
    expect(api.remove).toHaveBeenCalledWith('col_1');
    expect(navigate).toHaveBeenCalledWith(['/folie-shop/collections']);
  });
});
