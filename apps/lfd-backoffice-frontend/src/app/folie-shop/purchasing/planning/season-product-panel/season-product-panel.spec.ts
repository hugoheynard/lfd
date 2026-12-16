import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../../stock/__tests__/settled';
import { directoryProduct } from '../../__tests__/directory-fixture';
import { grant, WRITE } from '../../__tests__/purchasing-fixture';
import { PurchasingReferencesService } from '../../data/purchasing-references.service';
import { SEASON } from '../__tests__/planning-fixture';
import { SeasonsService } from '../data/seasons.service';
import { SeasonProductPanel } from './season-product-panel';

async function render(editing: boolean) {
  const products = vi.fn(async () => [directoryProduct('prd_1'), directoryProduct('prd_2')]);
  const setProduct = vi.fn(async () => undefined);
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      grant(WRITE),
      { provide: PurchasingReferencesService, useValue: { products } },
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
    products,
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
    panel.references.set(['prd_1']);
    await panel.submit();
    expect(setProduct).toHaveBeenCalledWith('sea_1', 'prd_2', {
      carryOver: false,
      targetPieces: null,
      referenceProductIds: ['prd_1'],
    });
    expect(close).toHaveBeenCalledWith(true);
  });

  it('corrige une ligne sous le seul droit des achats, et garde une référence archivée', async () => {
    const { panel, root, setProduct } = await render(true);
    expect(root.textContent).not.toContain('droit');
    expect(root.querySelector('fold-multiselect')).not.toBeNull();
    panel.targetPieces.set(400);
    await panel.submit();
    expect(setProduct).toHaveBeenCalledWith('sea_1', 'prd_1', {
      carryOver: false,
      targetPieces: 400,
      referenceProductIds: ['prd_old'],
    });
  });
});
