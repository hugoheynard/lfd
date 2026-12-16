import { TestBed } from '@angular/core/testing';
import type { FolieShopProductStatus, StaffPermission } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { ProductsService } from '../../../data/products.service';
import { settled } from '../../../stock/__tests__/settled';
import { grant, WRITE } from '../../__tests__/purchasing-fixture';
import { SEASON, WRITE_CATALOGUE } from '../__tests__/planning-fixture';
import { SeasonsService } from '../data/seasons.service';
import { SeasonProductPanel } from './season-product-panel';

function summary(id: string, status: FolieShopProductStatus) {
  const category = { categoryId: 'cat_mugs', categoryName: { fr: 'Mugs' } };
  return { id, code: id.toUpperCase(), name: { fr: id }, ...category, status, variantCount: 1 };
}

async function render(editing: boolean, granted: readonly StaffPermission[] = WRITE_CATALOGUE) {
  const list = vi.fn(async (status: FolieShopProductStatus) =>
    status === 'published'
      ? [summary('prd_1', status), summary('prd_2', status)]
      : status === 'archived'
        ? [summary('prd_old', status)]
        : [],
  );
  const setProduct = vi.fn(async () => undefined);
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      grant(granted),
      { provide: ProductsService, useValue: { list } },
      { provide: SeasonsService, useValue: { setProduct } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(SeasonProductPanel);
  fixture.componentRef.setInput('data', {
    season: SEASON,
    product: editing ? SEASON.products[0] : null,
  });
  await settled(fixture);
  return {
    panel: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    list,
    setProduct,
    close,
  };
}

describe('SeasonProductPanel', () => {
  it('ajoute un produit sans quantité visée', async () => {
    const { panel, setProduct, close } = await render(false);
    await panel.submit();
    expect(setProduct).not.toHaveBeenCalled();
    panel.productId.set('prd_2');
    panel.references.set(['prd_old']);
    await panel.submit();
    expect(setProduct).toHaveBeenCalledWith('sea_1', 'prd_2', {
      carryOver: false,
      targetPieces: null,
      referenceProductIds: ['prd_old'],
    });
    expect(close).toHaveBeenCalledWith(true);
  });

  it('sans le droit du catalogue, ne l’appelle pas et garde les références', async () => {
    const { panel, root, list, setProduct } = await render(true, WRITE);
    expect(list).not.toHaveBeenCalled();
    expect(root.querySelector('[data-no-catalogue]')).not.toBeNull();
    panel.targetPieces.set(400);
    await panel.submit();
    expect(setProduct).toHaveBeenCalledWith('sea_1', 'prd_1', {
      carryOver: false,
      targetPieces: 400,
      referenceProductIds: ['prd_old'],
    });
  });
});
