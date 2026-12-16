import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { FolieShopArticleCodeView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { settled } from '../../__tests__/settled';
import { StockArticlesService } from '../../data/stock-articles.service';
import { httpRefusal } from '../../transfers/__tests__/http-refusal';
import { named } from '../__tests__/kit-fixture';
import { KitsService } from '../data/kits.service';
import { DeclareRecipePage } from './declare-recipe-page';

type Answer = readonly FolieShopArticleCodeView[];

const known = (code: string): Answer => [{ code, known: true, sku: code, article: named(code) }];

async function render() {
  const byCode = vi.fn(async ([code = '']: readonly string[]): Promise<Answer> => known(code));
  const declare = vi.fn(async (_payload: unknown, _key: string) => ({ id: 'kit_9' }));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: KitsService, useValue: { declare } },
      { provide: StockArticlesService, useValue: { byCode } },
      { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(DeclareRecipePage);
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, byCode, declare, navigate };
}

describe('DeclareRecipePage', () => {
  it('déclare le kit, ses composants et sa façon, puis mène à la recette', async () => {
    const { page, declare, navigate } = await render();
    for (const code of ['fs-box', 'FS-MUG', 'FS-MUG', 'FS-CAP']) {
      await page.scan(code);
    }
    page.chooseMode('virtual');
    await page.declare();
    expect(declare.mock.calls[0]?.[0]).toEqual({
      kitSku: 'FS-BOX',
      mode: 'virtual',
      components: [
        { sku: 'FS-MUG', quantity: 2 },
        { sku: 'FS-CAP', quantity: 1 },
      ],
    });
    expect(navigate).toHaveBeenCalledWith(['/folie-shop/stock/kits', 'kit_9']);
  });

  it('le premier code lu reste le kit, même si sa réponse arrive après la suivante', async () => {
    const { page, byCode } = await render();
    let answer: (found: Answer) => void = () => undefined;
    byCode.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    void page.scan('FS-BOX');
    const second = page.scan('FS-MUG');
    expect(page.blockers()[0]).toContain('se cherche encore');
    answer(known('FS-BOX'));
    await second;
    expect(page.draft.kit()?.sku).toBe('FS-BOX');
    expect(page.draft.components().map(({ sku }) => sku)).toEqual(['FS-MUG']);
  });

  it('un code inconnu n’entre pas ; un refus garde la saisie et sa clé', async () => {
    const { fixture, page, root, byCode, declare } = await render();
    await page.scan('FS-BOX');
    byCode.mockResolvedValueOnce([{ code: '999', known: false, sku: null, article: null }]);
    await page.scan('999');
    expect(page.draft.components()).toEqual([]);
    expect(page.draft.verdict()?.tone).toBe('refused');
    await page.declare();
    expect(declare).not.toHaveBeenCalled();
    await page.scan('FS-MUG');
    declare.mockRejectedValueOnce(httpRefusal('« FS-BOX » a déjà une recette en service.'));
    await page.declare();
    await settled(fixture);
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('déjà une recette');
    await page.declare();
    expect(declare.mock.calls[1]?.[1]).toBe(declare.mock.calls[0]?.[1]);
  });
});
