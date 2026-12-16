import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { settled } from '../../__tests__/settled';
import { FLOW, MARCH, TEE } from '../__tests__/value-fixture';
import { StockValueService } from '../data/stock-value.service';
import { ValueFlowCard } from './value-flow-card';

describe('ValueFlowCard', () => {
  it('montre la période qui s’enchaîne, sa variation, puis chaque article', async () => {
    const period = async () => ({
      ...MARCH,
      totals: FLOW,
      count: 1,
      items: [{ sku: 'FS-A-M', article: TEE, ...FLOW }],
    });
    TestBed.configureTestingModule({
      providers: [{ provide: StockValueService, useValue: { period } }],
    });
    const fixture = TestBed.createComponent(ValueFlowCard);
    fixture.componentRef.setInput('days', MARCH);
    fixture.componentRef.setInput('today', '2025-04-02');
    await settled(fixture);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('Le 1er mars 2025 au matin');
    expect(root.textContent).toMatch(/= 115,00/u);
    expect(root.querySelector('[data-variation]')?.textContent).toMatch(/\+\s15,00/u);
    expect(root.textContent).toContain('T-shirt Folie, M, Noir');
    // L'écart de coût a sa carte : ici, il fausserait l'addition sous les yeux.
    expect(root.textContent).not.toContain('2,50');
  });
});
