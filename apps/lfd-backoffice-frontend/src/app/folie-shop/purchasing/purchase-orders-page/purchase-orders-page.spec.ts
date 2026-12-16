import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  FolieShopPurchaseOrderStatus,
  FolieShopPurchaseOrderSummaryView,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../stock/__tests__/settled';
import { grant, ORDER, READ, WRITE } from '../__tests__/purchasing-fixture';
import { PurchaseOrdersService } from '../data/purchase-orders.service';
import { PurchaseOrdersPage } from './purchase-orders-page';

async function render(granted = READ, fails = false) {
  TestBed.resetTestingModule();
  const list = vi.fn(
    async (
      status: FolieShopPurchaseOrderStatus,
    ): Promise<readonly FolieShopPurchaseOrderSummaryView[]> => {
      if (fails) {
        throw new Error('hors ligne');
      }
      return status === 'placed' ? [ORDER] : [];
    },
  );
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grant(granted),
      { provide: PurchaseOrdersService, useValue: { list } },
    ],
  });
  const fixture = TestBed.createComponent(PurchaseOrdersPage);
  await settled(fixture);
  return {
    fixture,
    page: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    list,
  };
}

describe('PurchaseOrdersPage', () => {
  it('s’ouvre sur les commandes passées, puis filtre par état', async () => {
    const { fixture, page, root, list } = await render();
    expect(root.textContent).toContain('PO-TEST-0001');
    expect(root.textContent).toContain('1er mars 2020');
    page.tab.set('draft');
    await settled(fixture);
    expect(list.mock.calls).toEqual([['placed'], ['draft']]);
    expect(root.textContent).toContain('Aucun brouillon');
  });

  it('ne propose d’en commencer une qu’à qui peut écrire', async () => {
    expect((await render(READ)).root.querySelector('[data-new-order]')).toBeNull();
    expect((await render(WRITE)).root.querySelector('[data-new-order]')).not.toBeNull();
  });

  it('dit l’échec, jamais « aucune commande »', async () => {
    const { root } = await render(READ, true);
    expect(root.textContent).toContain('Impossible de charger les commandes');
    expect(root.textContent).not.toContain('Aucune commande');
  });
});
