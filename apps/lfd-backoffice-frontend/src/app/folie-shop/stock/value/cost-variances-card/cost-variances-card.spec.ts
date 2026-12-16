import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { settled } from '../../__tests__/settled';
import { grantReceiving } from '../../receiving/__tests__/receipt-fixture';
import { MARCH, VALUE_READ } from '../__tests__/value-fixture';
import { StockValueService } from '../data/stock-value.service';
import { CostVariancesCard } from './cost-variances-card';

describe('CostVariancesCard', () => {
  it('explique l’écart, et nomme celui qu’aucun article ne porte', async () => {
    const variances = async () => ({
      ...MARCH,
      totalMillicents: '250000',
      count: 1,
      items: [
        {
          id: 'cv_1',
          occurredAt: '2025-03-10T09:00:00.000Z',
          sku: null,
          article: null,
          amountMillicents: '250000',
          source: { type: 'late_cost', id: 'lc_1', document: null },
        },
      ],
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        grantReceiving(VALUE_READ),
        { provide: StockValueService, useValue: { variances } },
      ],
    });
    const fixture = TestBed.createComponent(CostVariancesCard);
    fixture.componentRef.setInput('days', MARCH);
    await settled(fixture);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[data-meaning]')?.textContent).toContain('connu trop tard');
    expect(root.querySelector('[data-total]')?.textContent).toMatch(/\+\s2,50/u);
    expect(root.textContent).toContain('Aucun article en particulier');
  });
});
