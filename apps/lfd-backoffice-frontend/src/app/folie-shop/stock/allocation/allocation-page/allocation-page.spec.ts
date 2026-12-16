import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopStockLocationView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { AT_ONLINE, AT_WAREHOUSE, LOCATIONS, WAREHOUSE } from '../../__tests__/stock-fixture';
import { settled } from '../../__tests__/settled';
import { StockLevelsService } from '../../data/stock-levels.service';
import { StockLocationsService } from '../../data/stock-locations.service';
import { StockMovesService } from '../../data/stock-moves.service';
import { grantReceiving, STOCK_WRITE } from '../../receiving/__tests__/receipt-fixture';
import { TO_SHOP, TO_WEB } from '../../replenishment/__tests__/replenishment-fixture';
import { ReplenishmentService } from '../../replenishment/data/replenishment.service';
import { AllocationPage } from './allocation-page';

const { sku } = AT_WAREHOUSE;
const BINS = [{ binId: 'bin_a', binCode: 'A-03-2', quantity: 2 }];

async function render(
  granted: readonly StaffPermission[] = STOCK_WRITE,
  locations: readonly FolieShopStockLocationView[] = LOCATIONS,
  reassort?: string,
) {
  const at = vi.fn(async (id: string) => (id === 'loc_w' ? [AT_WAREHOUSE] : [AT_ONLINE]));
  const propose = vi.fn(async () => [{ sku, quantity: 2, available: 11, bins: BINS }]);
  const proposals = vi.fn(async () => ({ routes: [TO_SHOP, TO_WEB], unmet: [], truncated: false }));
  const allocate = vi.fn(async (_payload: unknown, _key: string) => undefined);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(granted),
      { provide: StockLocationsService, useValue: { list: async () => locations } },
      { provide: StockLevelsService, useValue: { at } },
      { provide: StockMovesService, useValue: { propose, allocate } },
      { provide: ReplenishmentService, useValue: { proposals } },
      { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(AllocationPage);
  fixture.componentRef.setInput('reassort', reassort);
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, at, propose, allocate, proposals };
}

describe('AllocationPage', () => {
  it('demande la proposition, l’envoie, puis relit les deux côtés', async () => {
    const { fixture, page, root, at, propose, allocate } = await render();
    page.lines.set([{ sku, quantity: 2 }]);
    await settled(fixture);
    await page.propose();
    await settled(fixture);
    expect(propose).toHaveBeenCalledWith({
      onlineLocationId: 'loc_o',
      direction: 'allocate',
      lines: [{ sku, quantity: 2 }],
    });
    expect(root.querySelector('app-allocation-proposal-card')).not.toBeNull();
    await page.confirm([{ binId: 'bin_a', sku, quantity: 2 }]);
    expect(allocate.mock.calls[0]?.[0]).toEqual({
      onlineLocationId: 'loc_o',
      direction: 'allocate',
      lines: [{ binId: 'bin_a', sku, quantity: 2 }],
    });
    expect(page.lines()).toEqual([]);
    expect(at).toHaveBeenCalledTimes(4);
  });

  it('venu du réassort, remplit la demande une seule fois, et seulement du trajet du web', async () => {
    const { fixture, page, proposals } = await render(STOCK_WRITE, LOCATIONS, 'loc_o');
    expect(page.lines()).toEqual([{ sku: 'FS-A-M', quantity: 7 }]);
    await page.confirm([{ binId: 'bin_a', sku: 'FS-A-M', quantity: 7 }]);
    await settled(fixture);
    expect(page.lines()).toEqual([]);
    expect(proposals).toHaveBeenCalledOnce();
  });

  it('ouvert seul, ne demande pas le réassort', async () => {
    const { page, proposals } = await render();
    expect(proposals).not.toHaveBeenCalled();
    expect(page.lines()).toEqual([]);
  });

  it('une demande changée efface la proposition d’avant', async () => {
    const { fixture, page } = await render();
    page.lines.set([{ sku, quantity: 2 }]);
    await settled(fixture);
    await page.propose();
    expect(page.proposal()).not.toBeNull();
    page.direction.set('deallocate');
    await settled(fixture);
    expect(page.proposal()).toBeNull();
  });

  it('un échec garde la demande, et le réessai la même clé', async () => {
    const { page, allocate } = await render();
    page.lines.set([{ sku, quantity: 2 }]);
    allocate.mockRejectedValueOnce(new Error('réseau'));
    const lines = [{ binId: 'bin_a', sku, quantity: 2 }];
    await page.confirm(lines);
    expect(page.lines()).toHaveLength(1);
    await page.confirm(lines);
    expect(allocate.mock.calls[1]?.[1]).toBe(allocate.mock.calls[0]?.[1]);
  });

  it('en lecture seule, les deux disponibles sans aucun geste', async () => {
    const { root } = await render(['folie_shop_stock:read']);
    expect(root.textContent).toContain('Disponible au web');
    expect(root.querySelector('app-allocation-request-card')).toBeNull();
  });

  it('sans boutique en ligne, mène aux emplacements', async () => {
    const { root } = await render(STOCK_WRITE, [WAREHOUSE]);
    expect(root.textContent).toContain('Aucune boutique en ligne');
  });
});
