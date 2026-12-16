import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  FolieShopArticlePrintLabelView,
  FolieShopReceiptView,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { settled } from '../../__tests__/settled';
import { StockArticlesService } from '../../data/stock-articles.service';
import { READY } from '../../receiving/__tests__/receipt-fixture';
import { ReceiptsService } from '../../receiving/data/receipts.service';
import { EAN, label } from '../__tests__/label-fixture';
import { LabelsPage } from './labels-page';

const VALIDATED: FolieShopReceiptView = { ...READY, status: 'validated' };

async function render(
  options: { readonly reception?: string; readonly receipt?: FolieShopReceiptView } = {},
) {
  const articles = {
    byCode: vi.fn(async ([code = '']: readonly string[]) => [
      { code, known: code !== '999', sku: code === '999' ? null : code, article: null },
    ]),
    labels: vi.fn(
      async (skus: readonly string[]): Promise<readonly FolieShopArticlePrintLabelView[]> =>
        skus.map((sku) => label({ sku })),
    ),
  };
  const one = vi.fn(async () => options.receipt ?? VALIDATED);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: PermissionsStore, useValue: { can: () => true } },
      { provide: StockArticlesService, useValue: articles },
      { provide: ReceiptsService, useValue: { one } },
    ],
  });
  const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
  const fixture = TestBed.createComponent(LabelsPage);
  fixture.componentRef.setInput('reception', options.reception);
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, articles, one, print };
}

describe('LabelsPage', () => {
  it('ajoute des articles au scan, puis imprime depuis la case choisie', async () => {
    const { fixture, page, root, articles, one, print } = await render();
    expect(one).not.toHaveBeenCalled();
    page.print();
    expect(print).not.toHaveBeenCalled();
    await page.scan('fs-k7m3qt-m-03');
    await page.scan('FS-K7M3QT-M-03');
    // Déjà dans la liste, son étiquette ne se relit pas.
    expect(articles.labels).toHaveBeenCalledExactlyOnceWith(['FS-K7M3QT-M-03']);
    page.firstCell.set(24);
    await settled(fixture);
    expect(root.querySelectorAll('[data-sheet]')).toHaveLength(2);
    expect(root.querySelectorAll('[data-print-label]')).toHaveLength(2);
    page.print();
    expect(print).toHaveBeenCalledOnce();
  });

  it('un code inconnu, ou une case hors de la planche, n’imprime rien', async () => {
    const { page } = await render();
    await page.scan('999');
    expect(page.draft.lines()).toEqual([]);
    expect(page.draft.verdict()?.tone).toBe('refused');
    await page.scan('FS-A');
    page.firstCell.set(25);
    expect(page.blockers()).toEqual(['La première case va de 1 à 24.']);
    expect(page.sheets()).toEqual([]);
  });

  it('une réception validée remplit la liste : une étiquette par pièce bonne', async () => {
    const { page, root, articles } = await render({ reception: 'rcp_1' });
    expect(articles.labels).toHaveBeenCalledExactlyOnceWith(['FS-A-M', 'FS-B-S']);
    expect(page.draft.lines().map(({ quantity }) => quantity)).toEqual([11, 4]);
    expect(root.querySelector('[data-receipt]')?.textContent).toContain('MSKU-1');
  });

  it('une réception qui se compte encore ne donne pas d’étiquettes', async () => {
    const { page, root, articles } = await render({ reception: 'rcp_1', receipt: READY });
    expect(root.querySelector('[data-receipt-counting]')).not.toBeNull();
    expect(articles.labels).not.toHaveBeenCalled();
    expect(page.draft.lines()).toEqual([]);
  });

  it('sur la petite planche, un code illisible ne s’imprime pas : elle propose la grande', async () => {
    const { fixture, page, root, articles } = await render();
    await page.scan('FS-K7M3QT-M-03');
    page.chooseFormat('a4-65');
    await settled(fixture);
    expect(root.querySelector('[data-too-wide]')?.textContent).toContain('FS-K7M3QT-M-03');
    expect(root.querySelector('[data-print]')).toBeNull();
    root.querySelector<HTMLButtonElement>('[data-too-wide] button')?.click();
    await settled(fixture);
    expect(root.querySelector('[data-print]')).not.toBeNull();
    page.draft.remove('FS-K7M3QT-M-03');
    articles.labels.mockResolvedValueOnce([label({ sku: 'FS-MUG', gtin: EAN })]);
    await page.scan('FS-MUG');
    page.chooseFormat('a4-65');
    expect(page.tooWide()).toBeNull();
    expect(page.sheets()).toHaveLength(1);
  });

  it('une référence qui ne tient nulle part se retire', async () => {
    const { fixture, page, root } = await render();
    await page.scan(`FS-${'X'.repeat(30)}`);
    await settled(fixture);
    expect(page.tooWide()?.fitsLarge).toBe(false);
    expect(root.querySelector('[data-too-wide]')?.textContent).toContain('aucune planche');
  });
});
