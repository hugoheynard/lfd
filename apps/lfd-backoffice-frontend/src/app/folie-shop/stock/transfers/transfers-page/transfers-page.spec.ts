import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { LOCATIONS } from '../../__tests__/stock-fixture';
import { settled } from '../../__tests__/settled';
import { StockLocationsService } from '../../data/stock-locations.service';
import {
  grantReceiving,
  panelsDouble,
  STOCK_WRITE,
} from '../../receiving/__tests__/receipt-fixture';
import { ScanSessions } from '../../scan/data/scan-sessions.service';
import { DRAFT, SHIPPED } from '../__tests__/transfer-fixture';
import { TransfersService } from '../data/transfers.service';
import { TransfersPage } from './transfers-page';

const ROWS = [
  { ...DRAFT, id: 'trf_2', reference: 'TR-2020-8', pieces: 4 },
  { ...SHIPPED, pieces: 7, late: true },
];

async function render(granted: readonly StaffPermission[], panelResult?: string) {
  const list = vi.fn(async (_status: string) => ROWS);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(granted),
      panelsDouble(panelResult).provider,
      { provide: TransfersService, useValue: { list } },
      { provide: StockLocationsService, useValue: { list: async () => LOCATIONS } },
      {
        provide: ScanSessions,
        useValue: { waitingCounts: async () => new Map([['transfer:trf_1:arrival', 3]]) },
      },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(TransfersPage);
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, list, navigate };
}

describe('TransfersPage', () => {
  it('range par état, ce qui arrive d’abord, avec le retard et les lectures du poste', async () => {
    const { root } = await render(STOCK_WRITE);
    const groups = [...root.querySelectorAll('[data-group]')];
    expect(groups.map((group) => group.getAttribute('data-group'))).toEqual(['shipped', 'draft']);
    expect(groups[0]?.querySelector('[data-late]')).not.toBeNull();
    expect(groups[0]?.querySelector('[data-waiting]')?.textContent).toContain('3 lectures');
    expect(groups[1]?.querySelector('[data-late]')).toBeNull();
  });

  it('créer mène au transfert ; sans le droit, rien à créer', async () => {
    const { page, navigate } = await render(STOCK_WRITE, 'trf_9');
    await page.draft();
    expect(navigate).toHaveBeenCalledWith(['/folie-shop/stock/transferts', 'trf_9']);
    TestBed.resetTestingModule();
    const reader = await render(['folie_shop_stock:read']);
    expect(reader.root.querySelector('[data-draft]')).toBeNull();
  });

  it('chaque onglet demande son état', async () => {
    const { fixture, page, root, list } = await render(STOCK_WRITE);
    list.mockRejectedValueOnce(new Error('réseau'));
    page.tab.set('received');
    await settled(fixture);
    expect(list.mock.calls).toEqual([['open'], ['received']]);
    expect(root.textContent).toContain('Impossible de charger les transferts');
  });
});
