import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type {
  FolieShopCategoryNode,
  FolieShopCategoryView,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { CategoriesService } from '../data/categories.service';
import { CategoryPage } from './category-page';

const TSHIRTS: FolieShopCategoryView = {
  id: 'cat_ts',
  name: { fr: 'T-shirts' },
  parentId: 'cat_tex',
  slug: 't-shirts',
  formerSlugs: ['tee-shirts'],
  rank: 2,
  template: { requiredAxes: ['size'], requiresComposition: true, defaultParcel: null },
  seo: { title: { fr: 'T-shirts bio' }, description: null },
  status: 'active',
};

function node(
  view: FolieShopCategoryView,
  children: FolieShopCategoryNode[] = [],
): FolieShopCategoryNode {
  return { ...view, children };
}

const TREE: FolieShopCategoryNode[] = [
  node({ ...TSHIRTS, id: 'cat_tex', name: { fr: 'Textile' }, parentId: null }, [
    node(TSHIRTS, [node({ ...TSHIRTS, id: 'cat_baby', name: { fr: 'Bébé' } })]),
  ]),
  node({ ...TSHIRTS, id: 'cat_goodies', name: { fr: 'Goodies' }, parentId: null }),
];

async function render(view: FolieShopCategoryView = TSHIRTS) {
  const api = {
    one: vi.fn(async () => view),
    tree: vi.fn(async () => TREE),
    rename: vi.fn(async () => {}),
    move: vi.fn(async () => {}),
    setRank: vi.fn(async () => {}),
    changeTemplate: vi.fn(async () => {}),
    changeSlug: vi.fn(async () => {}),
    setSeo: vi.fn(async () => {}),
    archive: vi.fn(async () => {}),
    restore: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
  };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [CategoryPage],
    providers: [
      provideRouter([]),
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission) => p.startsWith('folie_shop_catalogue') },
      },
      {
        provide: NotifyService,
        useValue: { success: () => {}, error: () => {}, refused: vi.fn() },
      },
      { provide: CategoriesService, useValue: api },
    ],
  });
  vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(CategoryPage);
  fixture.componentRef.setInput('id', 'cat_ts');
  await fixture.whenStable();
  // Deux lectures en parallèle : un second tour pour que le rendu suive.
  await fixture.whenStable();
  return { page: fixture.componentInstance, root: fixture.nativeElement as HTMLElement, api };
}

describe('CategoryPage', () => {
  it('s’ouvre en deux appels : la catégorie, et l’arbre en service', async () => {
    const { api, root } = await render();
    expect(api.one).toHaveBeenCalledTimes(1);
    expect(api.tree).toHaveBeenCalledTimes(1);
    expect(api.tree).toHaveBeenCalledWith('active');
    expect(root.textContent).toContain('Anciennes adresses : tee-shirts');
  });

  it('ne déplace que si le parent change, et ne range que si le rang change', async () => {
    const { page, api } = await render();
    page.draftRank.set(5);
    await page.place();
    expect(api.move).not.toHaveBeenCalled();
    expect(api.setRank).toHaveBeenCalledWith('cat_ts', 5);

    page.draftParent.set(null);
    await page.place();
    expect(api.move).toHaveBeenCalledWith('cat_ts', null);
  });

  it('efface un texte de référencement vidé, et garde l’autre', async () => {
    const { page, api } = await render();
    page.draftSeoTitle.set({ fr: '', en: '', it: '' });
    page.draftSeoDescription.set({ fr: 'Coton bio', en: '', it: '' });
    await page.setSeo();
    expect(api.setSeo).toHaveBeenCalledWith('cat_ts', {
      title: null,
      description: { fr: 'Coton bio' },
    });
  });

  it('archivée, se lit sans se modifier et propose la suppression', async () => {
    const { root } = await render({ ...TSHIRTS, status: 'archived' });
    expect(root.querySelector('[data-archived]')).not.toBeNull();
    expect(root.querySelector('[data-place]')).toBeNull();
    expect(root.querySelector('[data-remove]')).not.toBeNull();
  });
});
