import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { FolieShopStockDiscrepancyView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { settled } from '../../__tests__/settled';
import { grantReceiving, STOCK_WRITE } from '../../receiving/__tests__/receipt-fixture';
import { DiscrepanciesService } from '../data/discrepancies.service';
import { DiscrepanciesPage } from './discrepancies-page';

function discrepancy(sku: string, shop: 'Annecy' | 'Lyon'): FolieShopStockDiscrepancyView {
  return {
    id: `dis_${sku}`,
    locationId: `loc_${shop}`,
    locationName: shop,
    sku,
    pieces: 3,
    openedAt: '2020-03-01T09:00:00.000Z',
    origins: [{ shopSalesId: 'sal_1', soldOn: '2020-03-01', pieces: 3 }],
    article: null,
  };
}

const OPEN = [
  discrepancy('FS-A', 'Annecy'),
  discrepancy('FS-B', 'Annecy'),
  discrepancy('FS-A2', 'Lyon'),
];

async function render(granted: readonly StaffPermission[] = STOCK_WRITE, rows = OPEN) {
  const open = vi.fn(async () => rows);
  const countAll = vi.fn(async (_id: string, _key: string) => ({ id: 'cnt_5' }));
  const refused = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(granted),
      { provide: DiscrepanciesService, useValue: { open, countAll } },
      { provide: NotifyService, useValue: { success: vi.fn(), refused } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(DiscrepanciesPage);
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { page: fixture.componentInstance, root, open, countAll, refused, navigate };
}

describe('DiscrepanciesPage', () => {
  it('range par boutique, et mène aux ventes d’où vient l’écart', async () => {
    const { root } = await render();
    expect(root.querySelectorAll('[data-shop]')).toHaveLength(2);
    expect(root.querySelectorAll('[data-shop="loc_Annecy"] tbody tr')).toHaveLength(2);
    const origin = root.querySelector('a[href="/folie-shop/stock/ventes/sal_1"]');
    expect(origin?.textContent).toContain('1er mars 2020 (3 pièces)');
  });

  it('« compter ces articles » rappelle les ventes d’abord, et ouvre l’inventaire', async () => {
    const { page, root, countAll, navigate } = await render();
    expect(root.querySelector('[data-reminder]')).not.toBeNull();
    await page.count({ id: 'loc_Annecy', name: 'Annecy', rows: [] });
    expect(countAll).toHaveBeenCalledWith('loc_Annecy', expect.any(String));
    expect(navigate).toHaveBeenCalledWith(['/folie-shop/stock/inventaires', 'cnt_5']);
  });

  it('refusé, relit la liste et ne part nulle part', async () => {
    const { page, open, countAll, refused, navigate } = await render();
    countAll.mockRejectedValueOnce(new Error('réseau'));
    await page.count({ id: 'loc_Annecy', name: 'Annecy', rows: [] });
    expect(refused).toHaveBeenCalled();
    expect(open).toHaveBeenCalledTimes(2);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('en lecture seule, aucun inventaire à ouvrir ; vide, le dit', async () => {
    const reader = await render(['folie_shop_stock:read']);
    expect(reader.root.querySelector('[data-count]')).toBeNull();
    TestBed.resetTestingModule();
    const empty = await render(STOCK_WRITE, []);
    expect(empty.root.textContent).toContain('Aucun écart ouvert');
  });
});
