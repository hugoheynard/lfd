import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { panelsDouble } from '../../../stock/receiving/__tests__/receipt-fixture';
import { SEASON } from '../__tests__/planning-fixture';
import { SeasonsService } from '../data/seasons.service';
import { SeasonProductsCard } from './season-products-card';

const [PRODUCT] = SEASON.products;

async function render(editable = true, season = SEASON) {
  const removeProduct = vi.fn(async () => undefined);
  const refused = vi.fn();
  const panels = panelsDouble(true);
  TestBed.configureTestingModule({
    providers: [
      panels.provider,
      { provide: SeasonsService, useValue: { removeProduct } },
      { provide: NotifyService, useValue: { success: vi.fn(), refused } },
    ],
  });
  const fixture = TestBed.createComponent(SeasonProductsCard);
  fixture.componentRef.setInput('season', season);
  fixture.componentRef.setInput('editable', editable);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await fixture.whenStable();
  return {
    card: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    open: panels.open,
    removeProduct,
    refused,
    changed,
  };
}

describe('SeasonProductsCard', () => {
  it('montre la quantité visée, et corrige la ligne choisie', async () => {
    const { card, root, open, changed } = await render();
    expect(root.textContent).toContain('300');
    await card.edit(PRODUCT ?? null);
    expect(open.mock.calls[0]?.[1].data).toEqual({ season: SEASON, product: PRODUCT });
    expect(changed).toHaveBeenCalledOnce();
  });

  it('un retrait refusé ne fait rien relire', async () => {
    const { card, removeProduct, refused, changed } = await render();
    removeProduct.mockRejectedValueOnce(new Error('archivée'));
    if (PRODUCT !== undefined) {
      await card.remove(PRODUCT);
    }
    expect(removeProduct).toHaveBeenCalledWith('sea_1', 'prd_1');
    expect(refused).toHaveBeenCalledOnce();
    expect(changed).not.toHaveBeenCalled();
  });

  it('en lecture seule, aucun geste', async () => {
    const { root } = await render(false);
    expect(
      root.querySelector('[data-add-product], [data-edit-product], [data-remove-product]'),
    ).toBeNull();
  });

  it('sans produit, dit par où commencer', async () => {
    const { root } = await render(true, { ...SEASON, products: [] });
    expect(root.textContent).toContain('Aucun produit dans cette saison');
  });
});
