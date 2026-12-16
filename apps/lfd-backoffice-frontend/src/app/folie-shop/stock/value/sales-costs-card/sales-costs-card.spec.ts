import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { settled } from '../../__tests__/settled';
import { MARCH, TEE } from '../__tests__/value-fixture';
import { StockValueService } from '../data/stock-value.service';
import { SalesCostsCard } from './sales-costs-card';

const COSTS = {
  online: { pieces: 2, costMillicents: '2000000' },
  shops: { pieces: 1, costMillicents: '1000000' },
  total: { pieces: 3, costMillicents: '3000000' },
};

async function render(items: readonly unknown[]) {
  const salesCosts = async () => ({ ...MARCH, ...COSTS, count: items.length, items });
  TestBed.configureTestingModule({
    providers: [{ provide: StockValueService, useValue: { salesCosts } }],
  });
  const fixture = TestBed.createComponent(SalesCostsCard);
  fixture.componentRef.setInput('days', MARCH);
  await settled(fixture);
  return fixture.nativeElement as HTMLElement;
}

describe('SalesCostsCard', () => {
  it('donne le coût en ligne, en boutique et en tout, et dit que ce n’est pas la marge', async () => {
    const root = await render([{ sku: 'FS-A-M', article: TEE, ...COSTS }]);
    expect(root.querySelector('[data-totals]')?.textContent).toMatch(/30,00.*3 pièces/su);
    expect(root.querySelector('[data-no-margin]')?.textContent).toContain('pas la marge');
  });

  it('sans vente, ne montre pas de zéros', async () => {
    const root = await render([]);
    expect(root.textContent).toContain('Aucune vente sur la période');
    expect(root.querySelector('[data-totals]')).toBeNull();
  });
});
