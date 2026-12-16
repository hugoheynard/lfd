import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopKitRecipeView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { settled } from '../../__tests__/settled';
import { grantReceiving, STOCK_WRITE } from '../../receiving/__tests__/receipt-fixture';
import { ARCHIVED, RECIPE, VIRTUAL } from '../__tests__/kit-fixture';
import { KitsService } from '../data/kits.service';
import { KitRecipePage } from './kit-recipe-page';

async function render(
  recipe: () => Promise<FolieShopKitRecipeView>,
  granted: readonly StaffPermission[] = STOCK_WRITE,
) {
  const archive = vi.fn(async (_id: string) => undefined);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(granted),
      { provide: KitsService, useValue: { recipe, archive } },
      { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(KitRecipePage);
  fixture.componentRef.setInput('id', 'kit_1');
  await settled(fixture);
  return { page: fixture.componentInstance, root: fixture.nativeElement as HTMLElement, archive };
}

const has = (root: HTMLElement, mark: string): boolean => root.querySelector(mark) !== null;

describe('KitRecipePage', () => {
  it('en service : assembler, désassembler, archiver ; en lecture, rien de tout cela', async () => {
    const { page, root, archive } = await render(async () => RECIPE);
    expect(root.querySelector('[data-assemble]')?.getAttribute('href')).toContain('recette=kit_1');
    expect(has(root, '[data-disassemble]') && has(root, '[data-archive]')).toBe(true);
    await page.archive();
    expect(archive).toHaveBeenCalledExactlyOnceWith('kit_1');
    TestBed.resetTestingModule();
    const reader = await render(async () => RECIPE, ['folie_shop_stock:read']);
    expect(has(reader.root, '[data-assemble], [data-disassemble], [data-archive]')).toBe(false);
  });

  it('archivée, elle désassemble encore, et rien d’autre', async () => {
    const { root } = await render(async () => ARCHIVED);
    expect(root.querySelector('[data-archived]')?.textContent).toContain('désassembler');
    expect(has(root, '[data-disassemble]')).toBe(true);
    expect(has(root, '[data-assemble], [data-archive]')).toBe(false);
  });

  it('montée à la vente, elle ne s’assemble pas', async () => {
    const { root } = await render(async () => VIRTUAL);
    expect(root.querySelector('[data-explanation]')?.textContent).toContain('à la vente');
    expect(has(root, '[data-assemble], [data-disassemble]')).toBe(false);
  });

  it('un échec de chargement se dit', async () => {
    const { root } = await render(() => Promise.reject(new Error('réseau')));
    expect(root.textContent).toContain('Impossible de charger la recette');
  });
});
