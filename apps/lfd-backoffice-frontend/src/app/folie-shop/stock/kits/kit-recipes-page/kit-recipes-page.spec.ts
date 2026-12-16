import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopKitRecipeView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../__tests__/settled';
import { grantReceiving, STOCK_WRITE } from '../../receiving/__tests__/receipt-fixture';
import { RECIPE, VIRTUAL } from '../__tests__/kit-fixture';
import { KitsService } from '../data/kits.service';
import { KitRecipesPage } from './kit-recipes-page';

async function render(granted: readonly StaffPermission[]) {
  const recipes = vi.fn(async (_status: string): Promise<readonly FolieShopKitRecipeView[]> => [
    RECIPE,
    VIRTUAL,
  ]);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(granted),
      { provide: KitsService, useValue: { recipes } },
    ],
  });
  const fixture = TestBed.createComponent(KitRecipesPage);
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, recipes };
}

describe('KitRecipesPage', () => {
  it('montre le contenu et la façon ; déclarer suit le droit d’écrire', async () => {
    const { root } = await render(STOCK_WRITE);
    expect(root.textContent).toContain('2 × Mug ; 1 × Bonnet');
    expect(root.textContent).toContain('Assemblé à l’avance');
    expect(root.textContent).toContain('Monté à la vente');
    expect(root.querySelector('[data-declare]')).not.toBeNull();
    TestBed.resetTestingModule();
    const reader = await render(['folie_shop_stock:read']);
    expect(reader.root.querySelector('[data-declare]')).toBeNull();
  });

  it('les archivées ont leur onglet ; un échec n’est pas un vide', async () => {
    const { fixture, page, root, recipes } = await render(STOCK_WRITE);
    recipes.mockRejectedValueOnce(new Error('réseau'));
    page.tab.set('archived');
    await settled(fixture);
    expect(recipes.mock.calls).toEqual([['active'], ['archived']]);
    expect(root.textContent).toContain('Impossible de charger les recettes');
    recipes.mockResolvedValueOnce([]);
    await page.reload();
    await settled(fixture);
    expect(root.textContent).toContain('Aucune recette archivée');
  });
});
