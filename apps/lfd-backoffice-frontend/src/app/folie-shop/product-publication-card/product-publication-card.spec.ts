import { TestBed } from '@angular/core/testing';
import type { FolieShopProductView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../notify.service';
import { productView } from '../__tests__/product-fixture';
import { ProductsService } from '../data/products.service';
import { ProductPublicationCard } from './product-publication-card';

async function render(product: FolieShopProductView) {
  const refusal = new Error('Il manque une adresse.');
  const api = {
    publish: vi.fn(async () => {
      throw refusal;
    }),
    unpublish: vi.fn(async () => {}),
  };
  const notify = { success: vi.fn(), refused: vi.fn() };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: ProductsService, useValue: api },
      { provide: NotifyService, useValue: notify },
    ],
  });
  const fixture = TestBed.createComponent(ProductPublicationCard);
  fixture.componentRef.setInput('product', product);
  fixture.componentRef.setInput('canManage', true);
  await fixture.whenStable();
  let changed = 0;
  fixture.componentInstance.changed.subscribe(() => (changed += 1));
  return {
    card: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    api,
    notify,
    refusal,
    changed: () => changed,
  };
}

describe('ProductPublicationCard', () => {
  it('liste les manques de la vue, et montre le refus de publier tel quel', async () => {
    const { card, root, notify, refusal, changed } = await render(
      productView({
        publicationGaps: [{ kind: 'slug_missing', message: 'Il manque une adresse.' }],
      }),
    );
    expect(root.querySelector('[data-publication-gaps]')?.textContent).toContain(
      'Il manque une adresse.',
    );
    await card.publish();
    expect(notify.refused).toHaveBeenCalledWith(refusal, expect.any(String));
    expect(changed()).toBe(1);
  });

  it('propose de dépublier un produit en ligne', async () => {
    const { card, root, api } = await render(productView({ status: 'published' }));
    expect(root.querySelector('[data-publish]')).toBeNull();
    expect(root.querySelector('[data-unpublish]')).not.toBeNull();
    await card.unpublish();
    expect(api.unpublish).toHaveBeenCalledWith('p_tshirt');
  });
});
