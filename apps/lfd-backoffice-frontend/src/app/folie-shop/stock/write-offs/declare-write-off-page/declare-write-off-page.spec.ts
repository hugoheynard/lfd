import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { FolieShopArticleCodeView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { settled } from '../../__tests__/settled';
import { AT_WAREHOUSE, LOCATIONS } from '../../__tests__/stock-fixture';
import { StockArticlesService } from '../../data/stock-articles.service';
import { StockLevelsService } from '../../data/stock-levels.service';
import { StockLocationsService } from '../../data/stock-locations.service';
import { httpRefusal } from '../../transfers/__tests__/http-refusal';
import { WriteOffsService } from '../data/write-offs.service';
import { DeclareWriteOffPage } from './declare-write-off-page';

const { sku } = AT_WAREHOUSE;

async function render() {
  const byCode = vi.fn(
    async (_codes: readonly string[]): Promise<readonly FolieShopArticleCodeView[]> => [],
  );
  const declare = vi.fn(async (_payload: unknown, _key: string) => ({ id: 'wof_1' }));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: WriteOffsService, useValue: { declare } },
      { provide: StockArticlesService, useValue: { byCode } },
      { provide: StockLocationsService, useValue: { list: async () => LOCATIONS } },
      { provide: StockLevelsService, useValue: { at: async () => [AT_WAREHOUSE] } },
      { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(DeclareWriteOffPage);
  await settled(fixture);
  const page = fixture.componentInstance;
  page.chooseLocation('loc_w');
  await settled(fixture);
  return { fixture, page, root: fixture.nativeElement as HTMLElement, declare, navigate, byCode };
}

describe('DeclareWriteOffPage', () => {
  it('déclare ce qui est scanné et ce qui est choisi, puis mène à la perte', async () => {
    const { page, declare, navigate } = await render();
    await page.scan('GENERAL');
    await page.scan(sku);
    page.chooseBin('bin_a');
    page.sku.set(sku);
    page.quantity.set(4);
    page.add();
    page.reason.set('damaged');
    await page.declare();
    expect(declare.mock.calls[0]?.[0]).toEqual({
      locationId: 'loc_w',
      reason: 'damaged',
      note: null,
      lines: [
        { binId: 'bin_g', sku, quantity: 1 },
        { binId: 'bin_a', sku, quantity: 4 },
      ],
    });
    expect(navigate).toHaveBeenCalledWith(['/folie-shop/stock/pertes', 'wof_1']);
  });

  it('un code-barres va à l’adresse où il a été lu, même si elle a changé entre-temps', async () => {
    const { page, byCode } = await render();
    let answer: (found: readonly FolieShopArticleCodeView[]) => void = () => undefined;
    byCode.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    void page.scan('GENERAL');
    const reading = page.scan('3760123456789');
    void page.scan('A-03-2');
    expect(page.blockers()[0]).toContain('se cherche encore');
    answer([{ code: '3760123456789', known: true, sku, article: null }]);
    await reading;
    expect(page.draft.lines().map(({ bin }) => bin.code)).toEqual(['GENERAL']);
    await page.scan('999');
    expect(page.draft.verdict()?.message).toContain('Aucun article');
    expect(page.draft.pieces()).toBe(1);
  });

  it('dit ce qui manque ; « autre » s’explique', async () => {
    const { page, declare } = await render();
    expect(page.blockers()).toHaveLength(2);
    await page.scan('GENERAL');
    await page.scan(sku);
    page.reason.set('other');
    expect(page.blockers()[0]).toContain('s’explique');
    await page.declare();
    expect(declare).not.toHaveBeenCalled();
    page.note.set('Prêtée, jamais rendue.');
    expect(page.blockers()).toEqual([]);
  });

  it('un refus garde la liste, sa clé, et son emplacement', async () => {
    const { fixture, page, root, declare } = await render();
    declare.mockRejectedValueOnce(httpRefusal('Il n’en reste que 0 de libre.'));
    await page.scan('GENERAL');
    await page.scan(sku);
    page.reason.set('lost');
    await page.declare();
    await settled(fixture);
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('que 0 de libre');
    page.chooseLocation('loc_q');
    expect(page.locationId()).toBe('loc_w');
    await page.declare();
    expect(declare.mock.calls[1]?.[1]).toBe(declare.mock.calls[0]?.[1]);
  });
});
