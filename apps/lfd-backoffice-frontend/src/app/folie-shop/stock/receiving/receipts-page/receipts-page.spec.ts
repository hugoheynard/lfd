import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../__tests__/settled';
import { LOCATIONS } from '../../__tests__/stock-fixture';
import { StockLocationsService } from '../../data/stock-locations.service';
import { ScanSessions } from '../../scan/data/scan-sessions.service';
import { grantReceiving, panelsDouble, RECEIPT, STOCK_WRITE } from '../__tests__/receipt-fixture';
import { ReceiptsService } from '../data/receipts.service';
import { ReceiptsPage } from './receipts-page';

const SHIPMENT = {
  id: 'shp_2',
  reference: 'MSKU-2',
  warehouseId: 'loc_w',
  arrivedOn: '2020-03-01',
  pieces: 19,
};

async function render(granted: readonly StaffPermission[], panelResult?: string) {
  const awaited = vi.fn(async () => [SHIPMENT]);
  const list = vi.fn(async (_status: string) => [RECEIPT]);
  const panels = panelsDouble(panelResult);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(granted),
      panels.provider,
      { provide: ReceiptsService, useValue: { awaited, list } },
      { provide: StockLocationsService, useValue: { list: async () => LOCATIONS } },
      {
        provide: ScanSessions,
        useValue: { waitingCounts: async () => new Map([['receipt:rcp_1', 3]]) },
      },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(ReceiptsPage);
  await settled(fixture);
  return {
    fixture,
    page: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    awaited,
    list,
    navigate,
  };
}

describe('ReceiptsPage', () => {
  it('montre ce qui est à recevoir, ce qui se compte, et les lectures restées sur ce poste', async () => {
    const { root } = await render(STOCK_WRITE);
    expect(root.textContent).toContain('MSKU-2');
    expect(root.textContent).toContain('Entrepôt de Lyon');
    expect(root.querySelector('[data-waiting]')?.textContent).toContain('3 lectures à envoyer');
  });

  it('ne propose de recevoir qu’à qui peut écrire', async () => {
    const { root } = await render(['folie_shop_stock:read']);
    expect(root.querySelector('[data-receive]')).toBeNull();
  });

  it('une réception ouverte mène à son comptage ; abandonnée, la liste se relit', async () => {
    const opened = await render(STOCK_WRITE, 'rcp_9');
    await opened.page.receive(SHIPMENT);
    expect(opened.navigate).toHaveBeenCalledWith(['/folie-shop/stock/receptions', 'rcp_9']);
    TestBed.resetTestingModule();
    const abandoned = await render(STOCK_WRITE);
    await abandoned.page.receive(SHIPMENT);
    expect(abandoned.navigate).not.toHaveBeenCalled();
    expect(abandoned.list).toHaveBeenCalledTimes(2);
  });

  it('les validées ne redemandent pas les conteneurs arrivés', async () => {
    const { fixture, page, awaited, list } = await render(STOCK_WRITE);
    page.tab.set('validated');
    await settled(fixture);
    expect(list.mock.calls).toEqual([['counting'], ['validated']]);
    expect(awaited).toHaveBeenCalledOnce();
  });
});
