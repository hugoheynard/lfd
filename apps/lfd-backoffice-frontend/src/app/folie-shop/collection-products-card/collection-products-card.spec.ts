import { TestBed } from '@angular/core/testing';
import type { FolieShopCollectionProductView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../notify.service';
import { CollectionsService } from '../data/collections.service';
import { ProductsService } from '../data/products.service';
import { CollectionProductsCard } from './collection-products-card';

function held(productId: string, status: FolieShopCollectionProductView['status'] = 'published') {
  return { productId, name: { fr: productId }, status };
}

function summary(id: string) {
  return {
    id,
    code: `FS-${id}`,
    name: { fr: id },
    categoryId: 'cat',
    categoryName: { fr: 'Cat' },
    status: 'draft' as const,
    variantCount: 1,
  };
}

async function render() {
  const collections = {
    addProduct: vi.fn(async () => {}),
    removeProduct: vi.fn(async () => {}),
    reorder: vi.fn(async () => {}),
  };
  const list = vi.fn(async (status: string) =>
    status === 'draft' ? [summary('p_a'), summary('p_new')] : [],
  );
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [CollectionProductsCard],
    providers: [
      { provide: NotifyService, useValue: { success: vi.fn(), error: vi.fn(), refused: vi.fn() } },
      { provide: CollectionsService, useValue: collections },
      { provide: ProductsService, useValue: { list } },
    ],
  });
  const fixture = TestBed.createComponent(CollectionProductsCard);
  fixture.componentRef.setInput('collectionId', 'col_1');
  fixture.componentRef.setInput('products', [held('p_a'), held('p_b', 'archived'), held('p_c')]);
  fixture.componentRef.setInput('editable', true);
  fixture.detectChanges();
  await fixture.whenStable();
  return { fixture, card: fixture.componentInstance, collections, list };
}

describe('CollectionProductsCard', () => {
  it('ne lit rien à l’ouverture, et lit les candidats une seule fois', async () => {
    const { card, list } = await render();
    expect(list).not.toHaveBeenCalled();
    await card.loadCandidates();
    await card.loadCandidates();
    expect(list).toHaveBeenCalledTimes(2);
    expect(list).toHaveBeenCalledWith('draft', null);
    expect(list).toHaveBeenCalledWith('published', null);
  });

  it('envoie la permutation entière après un déplacement au clavier', async () => {
    const { card, collections } = await render();
    await card.move(2, -1);
    expect(collections.reorder).toHaveBeenCalledWith('col_1', ['p_a', 'p_c', 'p_b']);
  });

  it('ne déplace pas la première ligne vers le haut', async () => {
    const { card, collections } = await render();
    await card.move(0, -1);
    expect(collections.reorder).not.toHaveBeenCalled();
  });

  it('ajoute et retire un produit', async () => {
    const { card, collections } = await render();
    await card.add('p_new');
    await card.remove('p_b');
    expect(collections.addProduct).toHaveBeenCalledWith('col_1', 'p_new');
    expect(collections.removeProduct).toHaveBeenCalledWith('col_1', 'p_b');
  });
});
