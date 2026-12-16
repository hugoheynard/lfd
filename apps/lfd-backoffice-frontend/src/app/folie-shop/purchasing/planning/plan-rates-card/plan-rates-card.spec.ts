import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { panelsDouble } from '../../../stock/receiving/__tests__/receipt-fixture';
import { BUDGET } from '../__tests__/planning-fixture';
import { PlanRatesCard } from './plan-rates-card';

async function render(editable = true) {
  const panels = panelsDouble(true);
  TestBed.configureTestingModule({ providers: [panels.provider] });
  const fixture = TestBed.createComponent(PlanRatesCard);
  fixture.componentRef.setInput('budget', BUDGET);
  fixture.componentRef.setInput('editable', editable);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { card: fixture.componentInstance, root, open: panels.open, changed };
}

describe('PlanRatesCard', () => {
  it('signale la devise sans taux, et ouvre sa saisie', async () => {
    const { root, open, changed } = await render();
    expect(root.textContent).toContain('1,0832 USD');
    root.querySelector<HTMLButtonElement>('[data-missing-rate] button')?.click();
    await vi.waitFor(() => expect(changed).toHaveBeenCalledOnce());
    expect(open.mock.calls[0]?.[1].data).toEqual({
      seasonId: 'sea_1',
      code: 'PE27',
      currencyCode: 'JPY',
      perEuro: null,
    });
  });

  it('en lecture seule, signale sans proposer de geste', async () => {
    const { root } = await render(false);
    expect(root.querySelector('[data-missing-rate]')).not.toBeNull();
    expect(root.querySelector('button')).toBeNull();
  });
});
