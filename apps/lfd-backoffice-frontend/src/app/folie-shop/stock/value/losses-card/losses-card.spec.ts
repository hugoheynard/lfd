import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { settled } from '../../__tests__/settled';
import { grantReceiving } from '../../receiving/__tests__/receipt-fixture';
import { MARCH, TEE, VALUE_READ } from '../__tests__/value-fixture';
import { StockValueService } from '../data/stock-value.service';
import { LossesCard } from './losses-card';

const LOSS = {
  id: 'mv_1',
  occurredAt: '2025-03-10T09:00:00.000Z',
  sku: 'FS-A-M',
  article: TEE,
  locationId: 'loc_w',
  locationName: 'Entrepôt de Lyon',
  reason: 'count_adjust',
  pieces: -1,
  valueMillicents: '-1000000',
  source: {
    type: 'count',
    id: 'cnt_1',
    document: { kind: 'count', id: 'cnt_1', reference: 'INV-3' },
  },
};

async function render(items: readonly unknown[]) {
  const losses = async () => ({
    ...MARCH,
    total: { pieces: -1, valueMillicents: '-1000000' },
    count: items.length,
    items,
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(VALUE_READ),
      { provide: StockValueService, useValue: { losses } },
    ],
  });
  const fixture = TestBed.createComponent(LossesCard);
  fixture.componentRef.setInput('days', MARCH);
  await settled(fixture);
  return fixture.nativeElement as HTMLElement;
}

describe('LossesCard', () => {
  it('dit chaque perte, son total, et mène à son document', async () => {
    const root = await render([LOSS]);
    expect(root.querySelector('[data-total]')?.textContent).toMatch(/−\s10,00.*1 pièce/su);
    expect(root.textContent).toContain('Pas retrouvé à l’inventaire');
    expect(root.querySelector('a')?.getAttribute('href')).toBe(
      '/folie-shop/stock/inventaires/cnt_1',
    );
  });

  it('sans perte, le dit', async () => {
    expect((await render([])).textContent).toContain('Aucune perte sur la période');
  });
});
