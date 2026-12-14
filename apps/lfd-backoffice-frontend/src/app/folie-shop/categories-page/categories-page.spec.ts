import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type {
  DeclareFolieShopCategoryPayload,
  FolieShopCategoryNode,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { CategoriesService } from '../data/categories.service';
import { CategoriesPage } from './categories-page';

function node(id: string, children: FolieShopCategoryNode[] = []): FolieShopCategoryNode {
  return {
    id,
    name: { fr: id },
    parentId: null,
    slug: id.toLowerCase(),
    formerSlugs: [],
    rank: 0,
    template: { requiredAxes: ['size', 'colour'], requiresComposition: true, defaultParcel: null },
    seo: { title: null, description: null },
    status: 'active',
    children,
  };
}

async function render() {
  const sent: { payload: DeclareFolieShopCategoryPayload; key: string }[] = [];
  const tree = vi.fn(async () => [node('Textile', [node('T-shirts')])]);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [CategoriesPage],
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
      {
        provide: CategoriesService,
        useValue: {
          tree,
          declare: async (payload: DeclareFolieShopCategoryPayload, key: string) => {
            sent.push({ payload, key });
            return { id: 'cat_new' };
          },
        },
      },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(CategoriesPage);
  await fixture.whenStable();
  return {
    page: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    tree,
    sent,
    navigate,
  };
}

describe('CategoriesPage', () => {
  it('montre l’arbre entier en un appel, avec ce que chaque gabarit exige', async () => {
    const { root, tree } = await render();
    expect(tree).toHaveBeenCalledTimes(1);
    expect(tree).toHaveBeenCalledWith('active');
    expect(root.textContent).toContain('T-shirts');
    expect(root.textContent).toContain('Taille, Couleur · composition');
  });

  it('déclare une catégorie sous son parent, axes dans l’ordre canonique, sans colis', async () => {
    const { page, sent, navigate } = await render();
    page.draftName.set('Sweats');
    page.draftParent.set('Textile');
    page.draftSlug.set(' sweats ');
    page.setAxis('colour', true);
    page.setAxis('size', true);
    page.draftComposition.set(true);
    await page.declare();

    expect(sent[0]?.payload).toEqual({
      name: { fr: 'Sweats' },
      parentId: 'Textile',
      slug: 'sweats',
      template: {
        requiredAxes: ['size', 'colour'],
        requiresComposition: true,
        defaultParcel: null,
      },
    });
    expect(sent[0]?.key).toMatch(/^[0-9a-f-]{36}$/u);
    expect(navigate).toHaveBeenCalledWith(['/folie-shop/categories', 'cat_new']);
    expect(page.draftName()).toBe('');
  });
});
