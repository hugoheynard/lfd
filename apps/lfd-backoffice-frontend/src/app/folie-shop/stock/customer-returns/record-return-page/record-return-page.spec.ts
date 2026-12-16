import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type {
  FolieShopArticleCodeView,
  FolieShopStockLocationView,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { settled } from '../../__tests__/settled';
import { LOCATIONS, ONLINE, WAREHOUSE } from '../../__tests__/stock-fixture';
import { StockArticlesService } from '../../data/stock-articles.service';
import { StockLocationsService } from '../../data/stock-locations.service';
import { httpRefusal } from '../../transfers/__tests__/http-refusal';
import { TEE } from '../../value/__tests__/value-fixture';
import { CustomerReturnsService } from '../data/customer-returns.service';
import { RecordReturnPage } from './record-return-page';

async function render(locations: readonly FolieShopStockLocationView[] = LOCATIONS) {
  const byCode = vi.fn(
    async ([code = '']: readonly string[]): Promise<readonly FolieShopArticleCodeView[]> =>
      code === '999'
        ? [{ code, known: false, sku: null, article: null }]
        : [{ code, known: true, sku: 'FS-A-M', article: TEE }],
  );
  const record = vi.fn(async (_payload: unknown, _key: string) => ({ id: 'crt_1' }));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: CustomerReturnsService, useValue: { record } },
      { provide: StockArticlesService, useValue: { byCode } },
      { provide: StockLocationsService, useValue: { list: async () => locations } },
      { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(RecordReturnPage);
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, byCode, record, navigate };
}

describe('RecordReturnPage', () => {
  it('envoie chaque pièce avec son état, puis mène au retour', async () => {
    const { page, root, record, navigate } = await render();
    expect(root.querySelector('[data-not-connected]')?.textContent).toContain(
      'aucun retour ne peut s’enregistrer',
    );
    page.orderLineRef.set(' WEB-1001/1 ');
    await page.put('FS-A-M', 1);
    page.verdict.set('damaged');
    page.code.set('3760123456789');
    page.quantity.set(2);
    await page.add();
    await page.record();
    expect(record.mock.calls[0]?.[0]).toEqual({
      orderLineRef: 'WEB-1001/1',
      warehouseId: 'loc_w',
      binId: null,
      pieces: [
        { sku: 'FS-A-M', verdict: 'restocked', quantity: 1 },
        { sku: 'FS-A-M', verdict: 'damaged', quantity: 2 },
      ],
    });
    expect(navigate).toHaveBeenCalledWith(['/folie-shop/stock/retours-clients', 'crt_1']);
  });

  it('une pièce garde l’état choisi à sa lecture', async () => {
    const { page } = await render();
    const reading = page.put('FS-A-M', 1);
    page.verdict.set('lost');
    expect(page.blockers()).toContain('Une pièce se cherche encore.');
    await reading;
    expect(page.draft.lines()[0]?.verdict).toBe('restocked');
    await page.put('999', 1);
    expect(page.draft.verdict()?.tone).toBe('refused');
    expect(page.draft.pieces()).toBe(1);
  });

  it('sans quarantaine, une pièce abîmée retient l’envoi', async () => {
    const { page, record } = await render([WAREHOUSE, ONLINE]);
    page.orderLineRef.set('WEB-1001/1');
    page.verdict.set('damaged');
    await page.put('FS-A-M', 1);
    expect(page.blockers()).toEqual([expect.stringContaining('pas de quarantaine')]);
    await page.record();
    expect(record).not.toHaveBeenCalled();
  });

  it('un refus garde la liste, et le réessai renvoie la même clé', async () => {
    const { fixture, page, root, record } = await render();
    record.mockRejectedValueOnce(httpRefusal('Aucune pièce n’est partie du stock.'));
    page.orderLineRef.set('WEB-9');
    await page.put('FS-A-M', 1);
    await page.record();
    await settled(fixture);
    expect(root.querySelector('[data-refusal]')?.textContent).toContain(
      'Aucune pièce n’est partie',
    );
    expect(page.draft.pieces()).toBe(1);
    await page.record();
    expect(record.mock.calls[1]?.[1]).toBe(record.mock.calls[0]?.[1]);
  });
});
