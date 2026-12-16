import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopArticleCodeView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { AT_WAREHOUSE, LOCATIONS } from '../../__tests__/stock-fixture';
import { settled } from '../../__tests__/settled';
import { StockArticlesService } from '../../data/stock-articles.service';
import { StockLevelsService } from '../../data/stock-levels.service';
import { StockLocationsService } from '../../data/stock-locations.service';
import { StockMovesService } from '../../data/stock-moves.service';
import { grantReceiving, STOCK_WRITE } from '../../receiving/__tests__/receipt-fixture';
import { BinMovesPage } from './bin-moves-page';

const { sku } = AT_WAREHOUSE;

async function render(granted: readonly StaffPermission[] = STOCK_WRITE) {
  const at = vi.fn(async () => [AT_WAREHOUSE]);
  const moveBins = vi.fn(async (_payload: unknown, _key: string): Promise<void> => undefined);
  const byCode = vi.fn(
    async (codes: readonly string[]): Promise<readonly FolieShopArticleCodeView[]> =>
      codes.map((code) => ({ code, known: false, sku: null, article: null })),
  );
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(granted),
      { provide: StockLocationsService, useValue: { list: async () => LOCATIONS } },
      { provide: StockLevelsService, useValue: { at } },
      { provide: StockArticlesService, useValue: { byCode } },
      { provide: StockMovesService, useValue: { moveBins } },
      { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(BinMovesPage);
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, at, moveBins, byCode };
}

describe('BinMovesPage', () => {
  it('range au scan et à la main en un geste, puis relit le stock', async () => {
    const { page, at, moveBins } = await render();
    void page.scan('GENERAL');
    void page.scan('A-03-2');
    void page.scan(sku);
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
    void page.scan('GENERAL');
    void page.scan('A-03-2');
    void page.scan(sku);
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
    void page.scan('GENERAL');
    void page.scan('A-03-2');
    void page.scan(sku);
    const sending = page.confirm();
    void page.scan(sku);
    expect(page.draft.verdict()?.tone).toBe('refused');
    expect(page.draft.lines()[0]?.quantity).toBe(1);
    answer();
    await sending;
  });

  it('un code-barres va au trajet où il a été lu, et retient le geste tant qu’il se cherche', async () => {
    const { page, moveBins, byCode } = await render();
    let answer: (found: readonly FolieShopArticleCodeView[]) => void = () => undefined;
    byCode.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    void page.scan('GENERAL');
    void page.scan('A-03-2');
    void page.scan(sku);
    const reading = page.scan('3760123456789');
    page.chooseFrom('bin_a');
    await page.confirm();
    expect(moveBins).not.toHaveBeenCalled();
    answer([{ code: '3760123456789', known: true, sku, article: null }]);
    await reading;
    expect(page.draft.lines().map(({ from, quantity }) => [from.code, quantity])).toEqual([
      ['GENERAL', 2],
    ]);
  });

  it('hors réseau ou inconnu, un code-barres n’entre pas dans la liste, et le dit', async () => {
    const { page, byCode } = await render();
    await page.scan('999');
    expect(page.draft.verdict()?.message).toContain('Aucun article');
    byCode.mockRejectedValueOnce(new Error('réseau'));
    await page.scan('3760123456789');
    expect(page.draft.verdict()?.message).toContain('Scannez à nouveau');
    expect(page.draft.lines()).toEqual([]);
  });

  it('sans le droit d’écrire, le dit au lieu d’offrir un geste refusé', async () => {
    const { root } = await render(['folie_shop_stock:read']);
    expect(root.textContent).toContain('Vous ne pouvez pas ranger');
    expect(root.querySelector('app-scan-field')).toBeNull();
  });
});
