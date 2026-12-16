import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { StockArticlesService } from '../data/stock-articles.service';
import { PickList } from './pick-list';

async function render() {
  const byCode = vi.fn(async (codes: readonly string[]) =>
    codes.map((code) => ({
      code,
      known: code !== '999',
      sku: code === '999' ? null : 'FS-B',
      article: null,
    })),
  );
  TestBed.configureTestingModule({
    providers: [{ provide: StockArticlesService, useValue: { byCode } }],
  });
  const fixture = TestBed.createComponent(PickList);
  fixture.componentRef.setInput('label', 'Articles');
  fixture.componentRef.setInput('options', [{ value: 'FS-A', label: 'FS-A' }]);
  fixture.componentRef.setInput('withReference', true);
  await fixture.whenStable();
  return {
    fixture,
    list: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    byCode,
  };
}

describe('PickList', () => {
  it('ajoute un choix une seule fois, et le retire', async () => {
    const { fixture, list, root } = await render();
    list.add('FS-A');
    list.add('FS-A');
    expect(list.picked()).toEqual(['FS-A']);
    await fixture.whenStable();
    root.querySelector<HTMLButtonElement>('[data-chosen] button')?.click();
    expect(list.picked()).toEqual([]);
  });

  it('prend une référence sans appel, un code-barres en un appel, et dit un code inconnu', async () => {
    const { fixture, list, root, byCode } = await render();
    list.reference.set('fs-z-01');
    await list.addReference();
    expect(byCode).not.toHaveBeenCalled();
    expect(list.picked()).toEqual(['FS-Z-01']);
    list.reference.set('3760123456789');
    const searching = list.addReference();
    expect(list.search.busy()).toBe(true);
    await searching;
    expect(list.picked()).toEqual(['FS-Z-01', 'FS-B']);
    list.reference.set('999');
    await list.addReference();
    await fixture.whenStable();
    expect(list.picked()).toHaveLength(2);
    expect(root.textContent).toContain('Aucun article ne porte le code 999');
  });
});
