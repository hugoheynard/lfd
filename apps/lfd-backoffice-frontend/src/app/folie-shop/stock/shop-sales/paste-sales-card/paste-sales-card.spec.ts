import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { StockArticlesService } from '../../data/stock-articles.service';
import { settled } from '../../__tests__/settled';
import { PasteSalesCard } from './paste-sales-card';

function provide(byCode = vi.fn()) {
  TestBed.configureTestingModule({
    providers: [{ provide: StockArticlesService, useValue: { byCode } }],
  });
}

describe('PasteSalesCard', () => {
  it('cherche les codes-barres avant de laisser ajouter, et se réessaie', async () => {
    const byCode = vi
      .fn(async (codes: readonly string[]) =>
        codes.map((code) => ({ code, known: true, sku: 'FS-B', article: null })),
      )
      .mockRejectedValueOnce(new Error('réseau'));
    provide(byCode);
    const fixture = TestBed.createComponent(PasteSalesCard);
    const card = fixture.componentInstance;
    const added: unknown[] = [];
    card.added.subscribe((lines) => added.push(lines));
    card.text.set('3760123456789;2\nFS-A;1');
    await settled(fixture);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[data-search-failed]')).not.toBeNull();
    card.add();
    expect(added).toEqual([]);
    await card.search();
    card.add();
    expect(added).toEqual([
      [
        { sku: 'FS-B', quantity: 2 },
        { sku: 'FS-A', quantity: 1 },
      ],
    ]);
    expect(byCode).toHaveBeenCalledTimes(2);
  });

  it('montre l’aperçu, ajoute ce qui se lit, et garde le reste à corriger', async () => {
    provide();
    const fixture = TestBed.createComponent(PasteSalesCard);
    const card = fixture.componentInstance;
    const added: unknown[] = [];
    card.added.subscribe((lines) => added.push(lines));
    const root = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    expect(root.querySelector('[data-summary]')).toBeNull();
    card.text.set('FS-A;2\nchose');
    await fixture.whenStable();
    expect(root.querySelector('[data-summary]')?.textContent).toContain('1 article lu, 2 pièces');
    expect(root.querySelector('[data-unreadable]')).not.toBeNull();
    card.add();
    expect(added).toEqual([[{ sku: 'FS-A', quantity: 2 }]]);
    expect(card.text()).toBe('chose');
    expect(card.pending()).toBe(true);
    card.add();
    expect(added).toHaveLength(1);
  });
});
