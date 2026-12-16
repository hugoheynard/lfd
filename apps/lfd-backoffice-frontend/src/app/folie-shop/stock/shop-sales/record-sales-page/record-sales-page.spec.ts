import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import type { FolieShopShopSalesView, FolieShopStockLocationView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { settled } from '../../__tests__/settled';
import { WAREHOUSE } from '../../__tests__/stock-fixture';
import { StockArticlesService } from '../../data/stock-articles.service';
import { StockLevelsService } from '../../data/stock-levels.service';
import { StockLocationsService } from '../../data/stock-locations.service';
import { httpRefusal } from '../../transfers/__tests__/http-refusal';
import { AT_SHOP, SALES, SHOP } from '../__tests__/sales-fixture';
import { ShopSalesService } from '../data/shop-sales.service';
import { PasteSalesCard } from '../paste-sales-card/paste-sales-card';
import { RecordSalesPage } from './record-sales-page';

const FREE_DAY = '2020-03-05';

async function render(
  locations: readonly FolieShopStockLocationView[] = [WAREHOUSE, SHOP],
  list = vi.fn(async (): Promise<readonly FolieShopShopSalesView[]> => [SALES]),
) {
  const record = vi.fn(async (_payload: unknown, _key: string) => ({ id: 'sal_2' }));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: StockArticlesService,
        useValue: {
          byCode: async (codes: readonly string[]) =>
            codes.map((code) => ({
              code,
              known: code === '3760123456789',
              sku: code === '3760123456789' ? 'FS-A' : null,
              article: null,
            })),
        },
      },
      { provide: ShopSalesService, useValue: { list, record } },
      { provide: StockLocationsService, useValue: { list: async () => locations } },
      { provide: StockLevelsService, useValue: { at: async () => [AT_SHOP] } },
      { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(RecordSalesPage);
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, list, record, navigate };
}

describe('RecordSalesPage', () => {
  it('une seule boutique est déjà choisie ; scan et main font un seul lot', async () => {
    const { fixture, page, record, navigate } = await render();
    expect(page.shopId()).toBe('loc_s');
    page.soldOn.set(FREE_DAY);
    await settled(fixture);
    await page.scan('FS-A');
    page.sku.set('fs-b');
    page.quantity.set(2);
    page.add();
    await page.record();
    expect(record.mock.calls[0]?.[0]).toEqual({
      locationId: 'loc_s',
      soldOn: FREE_DAY,
      supplement: false,
      lines: [
        { sku: 'FS-A', quantity: 1 },
        { sku: 'FS-B', quantity: 2 },
      ],
    });
    expect(navigate).toHaveBeenCalledWith(['/folie-shop/stock/ventes', 'sal_2']);
  });

  it('un code-barres connu entre dans la liste, un inconnu se dit', async () => {
    const { page } = await render();
    await page.scan('3760123456789');
    expect(page.draft.lines()).toEqual([{ sku: 'FS-A', quantity: 1 }]);
    await page.scan('999');
    expect(page.draft.verdict()?.tone).toBe('refused');
    expect(page.draft.pieces()).toBe(1);
  });

  it('un jour déjà saisi demande de dire « complément », et l’oublie si le jour change', async () => {
    const { fixture, page, root, record } = await render();
    await page.scan('FS-A');
    page.soldOn.set(SALES.soldOn);
    await settled(fixture);
    expect(root.querySelector('[data-already]')?.textContent).toContain('1er mars 2020');
    await page.record();
    expect(record).not.toHaveBeenCalled();
    page.supplement.set(true);
    await page.record();
    expect(record.mock.calls[0]?.[0]).toMatchObject({ supplement: true });
    page.soldOn.set(FREE_DAY);
    await settled(fixture);
    expect(page.supplement()).toBe(false);
  });

  it('un collage pas ajouté retient l’enregistrement : ses ventes se perdraient', async () => {
    const { fixture, page } = await render();
    page.soldOn.set(FREE_DAY);
    await page.scan('FS-A');
    await settled(fixture);
    expect(page.blockers()).toEqual([]);
    const paste = fixture.debugElement.query(By.directive(PasteSalesCard))
      .componentInstance as PasteSalesCard;
    paste.text.set('FS-C;4');
    expect(page.blockers()[0]).toContain('contient encore du texte');
    paste.add();
    expect(page.blockers()).toEqual([]);
    expect(page.draft.pieces()).toBe(5);
  });

  it('un refus garde la liste, se lit avec ses mots, et relit les jours saisis', async () => {
    const { fixture, page, root, list, record } = await render();
    page.soldOn.set(FREE_DAY);
    await page.scan('FS-A');
    await settled(fixture);
    record.mockRejectedValueOnce(httpRefusal('Le catalogue ne connaît pas FS-A.'));
    await page.record();
    await settled(fixture);
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('ne connaît pas FS-A');
    expect(page.draft.lines()).toHaveLength(1);
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('sans boutique, dit où en ouvrir une', async () => {
    const { root } = await render([WAREHOUSE]);
    expect(root.textContent).toContain('Aucune boutique en service');
  });

  it('sans les jours déjà saisis, la saisie reste possible et le complément se propose', async () => {
    const { fixture, page, root } = await render(
      [SHOP],
      vi.fn(() => Promise.reject(new Error('réseau'))),
    );
    page.soldOn.set(FREE_DAY);
    await settled(fixture);
    expect(root.querySelector('[data-shop-error]')).not.toBeNull();
    expect(root.querySelector('fold-checkbox')).not.toBeNull();
  });
});
