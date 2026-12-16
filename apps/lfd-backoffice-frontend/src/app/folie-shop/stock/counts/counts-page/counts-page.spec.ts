import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { FolieShopStockCountSummaryView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../__tests__/settled';
import { LOCATIONS } from '../../__tests__/stock-fixture';
import { StockLocationsService } from '../../data/stock-locations.service';
import {
  grantReceiving,
  panelsDouble,
  STOCK_WRITE,
} from '../../receiving/__tests__/receipt-fixture';
import { ScanSessions } from '../../scan/data/scan-sessions.service';
import { COUNT } from '../__tests__/count-fixture';
import { StockCountsService } from '../data/stock-counts.service';
import { CountsPage } from './counts-page';

const ROW: FolieShopStockCountSummaryView = {
  id: 'cnt_1',
  reference: COUNT.reference,
  location: COUNT.location,
  scope: 'all',
  status: 'counting',
  lines: 12,
  countedLines: 5,
  openedAt: COUNT.openedAt,
  finishedAt: null,
  validatedAt: null,
};

async function render(granted: readonly StaffPermission[], panelResult?: string) {
  const list = vi.fn(async (_status: string) => [ROW]);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(granted),
      panelsDouble(panelResult).provider,
      { provide: StockCountsService, useValue: { list } },
      { provide: StockLocationsService, useValue: { list: async () => LOCATIONS } },
      {
        provide: ScanSessions,
        useValue: { waitingCounts: async () => new Map([['count:cnt_1', 3]]) },
      },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(CountsPage);
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, list, navigate };
}

describe('CountsPage', () => {
  it('montre l’avancement, et les lectures restées sur ce poste', async () => {
    const { root } = await render(STOCK_WRITE);
    expect(root.textContent).toContain('5 sur 12');
    expect(root.querySelector('[data-waiting]')?.textContent).toContain('3 lectures');
  });

  it('ouvrir mène à l’inventaire ; sans le droit, rien à ouvrir', async () => {
    const { page, navigate } = await render(STOCK_WRITE, 'cnt_9');
    await page.openNew();
    expect(navigate).toHaveBeenCalledWith(['/folie-shop/stock/inventaires', 'cnt_9']);
    TestBed.resetTestingModule();
    const reader = await render(['folie_shop_stock:read']);
    expect(reader.root.querySelector('[data-open]')).toBeNull();
  });

  it('chaque onglet demande son état, et un échec n’est pas un vide', async () => {
    const { fixture, page, root, list } = await render(STOCK_WRITE);
    list.mockRejectedValueOnce(new Error('réseau'));
    page.tab.set('validated');
    await settled(fixture);
    expect(list.mock.calls).toEqual([['counting'], ['validated']]);
    expect(root.textContent).toContain('Impossible de charger les inventaires');
  });
});
