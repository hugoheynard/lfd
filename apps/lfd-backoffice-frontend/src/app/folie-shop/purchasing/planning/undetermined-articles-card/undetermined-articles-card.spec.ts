import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopUndeterminedArticleView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { panelsDouble } from '../../../stock/receiving/__tests__/receipt-fixture';
import { TSHIRT } from '../../__tests__/purchasing-fixture';
import { UndeterminedArticlesCard } from './undetermined-articles-card';

function article(index: number): FolieShopUndeterminedArticleView {
  return {
    sku: `FS-${String(index).padStart(3, '0')}`,
    article: TSHIRT,
    categoryId: 'cat_mugs',
    missing: index === 0 ? ['history'] : ['history', 'coverage'],
  };
}

async function render(count: number, editable = true) {
  const panels = panelsDouble(true);
  TestBed.configureTestingModule({ providers: [provideRouter([]), panels.provider] });
  const fixture = TestBed.createComponent(UndeterminedArticlesCard);
  fixture.componentRef.setInput(
    'articles',
    Array.from({ length: count }, (_, index) => article(index)),
  );
  fixture.componentRef.setInput('editable', editable);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, card: fixture.componentInstance, root, open: panels.open, changed };
}

describe('UndeterminedArticlesCard', () => {
  it('dit ce qui manque, et règle la couverture depuis la ligne', async () => {
    const { card, root, open, changed } = await render(2);
    expect(root.textContent).toContain('Pas encore de ventes, couverture voulue pas réglée');
    await card.cover(article(1));
    expect(open.mock.calls[0]?.[1].data).toEqual({
      categoryId: 'cat_mugs',
      name: 'Toute la catégorie de « T-shirt Folie »',
      weeks: null,
    });
    expect(changed).toHaveBeenCalledOnce();
  });

  it('se tourne page par page', async () => {
    const { fixture, card, root } = await render(51);
    expect(root.textContent).not.toContain('FS-050');
    card.page.set(2);
    await fixture.whenStable();
    expect(root.textContent).toContain('FS-050');
  });

  it('en lecture seule, aucun geste', async () => {
    expect((await render(2, false)).root.querySelector('[data-cover]')).toBeNull();
  });
});
