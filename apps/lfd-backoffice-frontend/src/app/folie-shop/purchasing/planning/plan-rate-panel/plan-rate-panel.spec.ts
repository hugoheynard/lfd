import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../../stock/__tests__/settled';
import { CURRENCIES } from '../../__tests__/purchasing-fixture';
import { PurchasingReferencesService } from '../../data/purchasing-references.service';
import { SeasonBudgetsService } from '../data/season-budgets.service';
import { PlanRatePanel, type PlanRatePanelData } from './plan-rate-panel';

async function render(data: Partial<PlanRatePanelData>) {
  const setRate = vi.fn(async () => undefined);
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: SeasonBudgetsService, useValue: { setRate } },
      { provide: PurchasingReferencesService, useValue: { currencies: async () => CURRENCIES } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(PlanRatePanel);
  const base = { seasonId: 'sea_1', code: 'PE27', currencyCode: null, perEuro: null };
  fixture.componentRef.setInput('data', { ...base, ...data });
  await settled(fixture);
  return {
    panel: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    setRate,
    close,
  };
}

describe('PlanRatePanel', () => {
  it('envoie le taux en texte, au point décimal', async () => {
    const { panel, setRate, close } = await render({});
    panel.perEuro.set('162,5');
    expect(panel.canSubmit()).toBe(false);
    panel.currencyCode.set('JPY');
    await panel.submit();
    expect(setRate).toHaveBeenCalledWith('sea_1', 'JPY', '162.5');
    expect(close).toHaveBeenCalledWith(true);
  });

  it('corrige un taux posé, ou le retire', async () => {
    const { panel, root, setRate } = await render({ currencyCode: 'USD', perEuro: '1.0832' });
    expect(panel.perEuro()).toBe('1,0832');
    expect(root.querySelector('app-currency-field')).toBeNull();
    await panel.withdraw();
    expect(setRate).toHaveBeenCalledWith('sea_1', 'USD', null);
  });
});
