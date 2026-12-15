import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { AT_WAREHOUSE, LOCATIONS } from '../../__tests__/stock-fixture';
import { settled } from '../../__tests__/settled';
import { StockLevelsService } from '../../data/stock-levels.service';
import { StockLocationsService } from '../../data/stock-locations.service';
import { StockMovesService } from '../../data/stock-moves.service';
import { grantReceiving, STOCK_WRITE } from '../../receiving/__tests__/receipt-fixture';
import { BinMovesPage } from './bin-moves-page';

const { sku } = AT_WAREHOUSE;

async function render(granted: readonly StaffPermission[] = STOCK_WRITE) {
  const at = vi.fn(async () => [AT_WAREHOUSE]);
  const moveBins = vi.fn(async (_payload: unknown, _key: string): Promise<void> => undefined);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(granted),
      { provide: StockLocationsService, useValue: { list: async () => LOCATIONS } },
      { provide: StockLevelsService, useValue: { at } },
      { provide: StockMovesService, useValue: { moveBins } },
      { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(BinMovesPage);
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, at, moveBins };
}

describe('BinMovesPage', () => {
  it('range au scan et à la main en un geste, puis relit le stock', async () => {
    const { page, at, moveBins } = await render();
    page.scan('GENERAL');
    page.scan('A-03-2');
    page.scan(sku);
    page.sku.set(sku);
    page.quantity.set(2);
    page.add();
    await page.confirm();
    expect(moveBins.mock.calls[0]?.[0]).toEqual({
      locationId: 'loc_w',
      lines: [{ sku, fromBinId: 'bin_g', toBinId: 'bin_a', quantity: 3 }],
    });
    expect(page.draft.lines()).toEqual([]);
    expect(page.draft.fromId()).toBe('bin_g');
    expect(at).toHaveBeenCalledTimes(2);
  });

  it('un échec garde la liste et sa clé ; l’emplacement ne change pas sous elle', async () => {
    const { fixture, page, root, moveBins } = await render();
    moveBins.mockRejectedValueOnce(new Error('réseau'));
    page.scan('GENERAL');
    page.scan('A-03-2');
    page.scan(sku);
    await page.confirm();
    expect(page.draft.lines()).toHaveLength(1);
    page.chooseLocation('loc_q');
    expect(page.draft.fromId()).toBe('bin_g');
    await settled(fixture);
    expect(root.querySelector('[data-location-kept]')?.textContent).toContain('Entrepôt de Lyon');
    await page.confirm();
    expect(moveBins.mock.calls[1]?.[1]).toBe(moveBins.mock.calls[0]?.[1]);
  });

  it('une pièce scannée pendant l’envoi ne se perd pas en silence', async () => {
    const { page, moveBins } = await render();
    let answer = (): void => undefined;
    moveBins.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    page.scan('GENERAL');
    page.scan('A-03-2');
    page.scan(sku);
    const sending = page.confirm();
    page.scan(sku);
    expect(page.draft.verdict()?.tone).toBe('refused');
    expect(page.draft.lines()[0]?.quantity).toBe(1);
    answer();
    await sending;
  });

  it('sans le droit d’écrire, le dit au lieu d’offrir un geste refusé', async () => {
    const { root } = await render(['folie_shop_stock:read']);
    expect(root.textContent).toContain('Vous ne pouvez pas ranger');
    expect(root.querySelector('app-scan-field')).toBeNull();
  });
});
