import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type {
  FolieShopCycleCountListView,
  FolieShopStockLocationView,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { settled } from '../../__tests__/settled';
import { LOCATIONS, ONLINE } from '../../__tests__/stock-fixture';
import { StockLocationsService } from '../../data/stock-locations.service';
import {
  grantReceiving,
  panelsDouble,
  STOCK_WRITE,
} from '../../receiving/__tests__/receipt-fixture';
import { httpRefusal } from '../../transfers/__tests__/http-refusal';
import { CADENCE, TODAY_LIST } from '../__tests__/cycle-count-fixture';
import { CycleCountService } from '../data/cycle-count.service';
import { CycleCountPage } from './cycle-count-page';

async function render(
  options: {
    readonly granted?: readonly StaffPermission[];
    readonly locations?: readonly FolieShopStockLocationView[];
    readonly list?: FolieShopCycleCountListView;
  } = {},
) {
  const today = vi.fn(async () => options.list ?? TODAY_LIST);
  const open = vi.fn(async (_payload: unknown, _key: string) => ({ id: 'cnt_9' }));
  const refused = vi.fn();
  const panels = panelsDouble({ ...CADENCE, bMonths: 6 });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(options.granted ?? STOCK_WRITE),
      panels.provider,
      { provide: CycleCountService, useValue: { today, open, cadence: async () => CADENCE } },
      {
        provide: StockLocationsService,
        useValue: { list: async () => options.locations ?? LOCATIONS },
      },
      { provide: NotifyService, useValue: { success: vi.fn(), refused } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(CycleCountPage);
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, today, open, refused, navigate };
}

describe('CycleCountPage', () => {
  it('dit ce qu’il reste, la fréquence en mots, et l’étagère trouvée vide', async () => {
    const { root, today } = await render();
    expect(today.mock.calls).toEqual([['loc_w']]);
    expect(root.querySelector('[data-progress]')?.textContent).toContain('5 articles à compter');
    expect(root.textContent).toContain('Tous les mois');
    expect(root.textContent).toContain('Jamais compté');
    expect(root.querySelector('[data-doubt]')?.textContent).toContain('A-03-2 trouvée vide');
  });

  it('ouvre l’inventaire des articles cochés, dans l’ordre de la liste', async () => {
    const { page, open, navigate } = await render();
    await page.open();
    expect(open).not.toHaveBeenCalled();
    page.toggleAll();
    await page.open();
    expect(open.mock.calls[0]?.[0]).toEqual({
      warehouseId: 'loc_w',
      skus: ['FS-B-S', 'FS-A-M'],
    });
    expect(navigate).toHaveBeenCalledWith(['/folie-shop/stock/inventaires', 'cnt_9']);
  });

  it('refusé, relit la liste, garde les cases et la clé', async () => {
    const { page, open, today, refused, navigate } = await render();
    const refusal = httpRefusal('Plus rien n’est à compter.');
    open.mockRejectedValueOnce(refusal);
    page.picked.set(new Set(['FS-A-M']));
    await page.open();
    expect(refused).toHaveBeenCalledWith(refusal, 'L’inventaire n’a pas pu être ouvert.');
    expect(navigate).not.toHaveBeenCalled();
    expect(today).toHaveBeenCalledTimes(2);
    expect([...page.picked()]).toEqual(['FS-A-M']);
    await page.open();
    expect(open.mock.calls[1]?.[1]).toBe(open.mock.calls[0]?.[1]);
  });

  it('une fréquence changée refait la liste', async () => {
    const { page, today } = await render();
    await page.setCadence();
    expect(today).toHaveBeenCalledTimes(2);
  });

  it('rien à compter est une bonne nouvelle', async () => {
    const { root } = await render({ list: { ...TODAY_LIST, dueCount: 0, lines: [] } });
    expect(root.textContent).toContain('Tout est compté');
    expect(root.querySelector('[data-open]')).toBeNull();
  });

  it('en lecture seule, la liste sans case ni geste', async () => {
    const { root } = await render({ granted: ['folie_shop_stock:read'] });
    expect(root.textContent).toContain('FS-A-M');
    expect(root.querySelector('[data-open], [data-toggle-all], [data-cadence]')).toBeNull();
    expect(root.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it('sans entrepôt, mène aux inventaires', async () => {
    const { root, today } = await render({ locations: [ONLINE] });
    expect(root.textContent).toContain('Aucun entrepôt en service');
    expect(today).not.toHaveBeenCalled();
  });
});
