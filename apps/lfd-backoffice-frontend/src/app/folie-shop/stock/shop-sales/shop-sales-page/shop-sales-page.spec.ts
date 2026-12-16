import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../__tests__/settled';
import { WAREHOUSE } from '../../__tests__/stock-fixture';
import { StockLocationsService } from '../../data/stock-locations.service';
import { grantReceiving, STOCK_WRITE } from '../../receiving/__tests__/receipt-fixture';
import { SALES, SHOP } from '../__tests__/sales-fixture';
import { ShopSalesService } from '../data/shop-sales.service';
import { ShopSalesPage } from './shop-sales-page';

async function render(granted: readonly StaffPermission[] = STOCK_WRITE) {
  const list = vi.fn(async (_shopId: string | null) => [SALES]);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(granted),
      { provide: ShopSalesService, useValue: { list } },
      { provide: StockLocationsService, useValue: { list: async () => [WAREHOUSE, SHOP] } },
    ],
  });
  const fixture = TestBed.createComponent(ShopSalesPage);
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, list };
}

describe('ShopSalesPage', () => {
  it('montre les jours saisis et leurs écarts, puis ceux d’une boutique', async () => {
    const { fixture, page, root, list } = await render();
    expect(root.textContent).toContain('1er mars 2020');
    expect(root.querySelector('[data-missing]')?.textContent).toContain('1 pièce en écart');
    page.shopId.set('loc_s');
    await settled(fixture);
    expect(list.mock.calls).toEqual([[null], ['loc_s']]);
  });

  it('saisir suit le droit d’écrire ; un échec n’est pas un vide', async () => {
    const { fixture, page, root, list } = await render(['folie_shop_stock:read']);
    expect(root.querySelector('[data-record]')).toBeNull();
    list.mockRejectedValueOnce(new Error('réseau'));
    await page.reload();
    await settled(fixture);
    expect(root.textContent).toContain('Impossible de charger les ventes');
  });
});
