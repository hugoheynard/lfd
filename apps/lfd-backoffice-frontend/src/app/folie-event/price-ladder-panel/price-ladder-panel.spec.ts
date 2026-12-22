import { TestBed } from '@angular/core/testing';
import type {
  FolieEventPriceStepView,
  SetFolieEventPriceStepsPayload,
} from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { ticketType } from '../__tests__/after-sale-fixtures';
import { event, notifyDouble, refusal } from '../__tests__/fixtures';
import { dateStep, rankStep } from '../__tests__/sale-fixtures';
import { SalesService } from '../data/sales.service';
import { PriceLadderPanel } from './price-ladder-panel';

const FIRST = rankStep('s_1', 101, 2000);
const SECOND = dateStep('s_2', 2500);
const MANUAL = dateStep('m_1', 1800, true);
const SAVED = [
  { id: 's_1', fromRank: 101, fromAt: null, priceCents: 2000 },
  { id: 's_2', fromRank: null, fromAt: { day: '2030-01-10', time: '22:00' }, priceCents: 2500 },
];

async function render(steps: readonly FolieEventPriceStepView[]) {
  const setPriceSteps = vi.fn(
    async (_id: string, _type: string, _payload: SetFolieEventPriceStepsPayload): Promise<void> =>
      undefined,
  );
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      notifyDouble().provider,
      { provide: FoldPanelRef, useValue: { close } },
      { provide: SalesService, useValue: { setPriceSteps } },
    ],
  });
  const type = ticketType(1500, { steps });
  const fixture = TestBed.createComponent(PriceLadderPanel);
  fixture.componentRef.setInput('data', { event: event({ ticketTypes: [type] }), type });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, setPriceSteps, close };
}

describe('PriceLadderPanel', () => {
  it('ajoute, monte et retire des marches, puis les enregistre dans l’ordre', async () => {
    const { panel, setPriceSteps, close } = await render([FIRST, SECOND]);
    expect(panel.canSaveLadder()).toBe(false);
    panel.add();
    expect(panel.canSaveLadder()).toBe(false);
    panel.set(2, { rank: 50, price: '17,50' });
    panel.raise(2);
    panel.remove(0);
    await panel.saveLadder();
    expect(setPriceSteps).toHaveBeenCalledExactlyOnceWith('ev_1', 'tt_1500', {
      version: 7,
      steps: [{ fromRank: 50, fromAt: null, priceCents: 1750 }, SAVED[1]],
      manualPriceCents: null,
    });
    expect(close).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('le prix changé à la main ne se montre ni ne repart comme une marche', async () => {
    const { panel, root, setPriceSteps } = await render([FIRST, MANUAL]);
    expect(root.querySelectorAll('[data-step]')).toHaveLength(1);
    panel.set(0, { price: '21' });
    await panel.saveLadder();
    expect(setPriceSteps.mock.lastCall?.[2]).toEqual({
      version: 7,
      steps: [{ ...SAVED[0], priceCents: 2100 }],
      manualPriceCents: null,
    });
  });

  it('changer le prix maintenant renvoie les marches enregistrées, pas la saisie en cours', async () => {
    const { fixture, panel, root, setPriceSteps } = await render([FIRST, SECOND]);
    panel.remove(0);
    await fixture.whenStable();
    expect(root.querySelector('[data-unsaved]')).not.toBeNull();
    panel.newPrice.set('12');
    await panel.changeNow();
    expect(setPriceSteps).toHaveBeenCalledExactlyOnceWith('ev_1', 'tt_1500', {
      version: 7,
      steps: SAVED,
      manualPriceCents: 1200,
    });
  });

  it('changer le prix demande une confirmation', async () => {
    const { fixture, panel, root, setPriceSteps } = await render([]);
    panel.newPrice.set('12');
    await fixture.whenStable();
    root.querySelector<HTMLButtonElement>('[data-change-now]')?.click();
    await fixture.whenStable();
    expect(setPriceSteps).not.toHaveBeenCalled();
    const confirm = [...root.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Oui, changer le prix'),
    );
    confirm?.click();
    await fixture.whenStable();
    expect(setPriceSteps).toHaveBeenCalledOnce();
  });

  it('reprendre l’échelle ne se propose qu’avec un prix à la main', async () => {
    const without = await render([FIRST]);
    expect(without.root.querySelector('[data-back]')).toBeNull();
    await without.panel.backToLadder();
    expect(without.setPriceSteps).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    const { panel, setPriceSteps } = await render([FIRST, SECOND, MANUAL]);
    panel.newPrice.set('18');
    expect(panel.canChangeNow()).toBe(false);
    panel.remove(0);
    await panel.backToLadder();
    expect(setPriceSteps).toHaveBeenCalledExactlyOnceWith('ev_1', 'tt_1500', {
      version: 7,
      steps: SAVED,
      manualPriceCents: null,
      backToLadder: true,
    });
  });

  it('un refus reste près de son geste, la saisie avec', async () => {
    const { fixture, panel, root, setPriceSteps, close } = await render([FIRST]);
    setPriceSteps.mockRejectedValueOnce(refusal('Cette marche sort des bornes du tarif.'));
    panel.set(0, { price: '99' });
    await panel.saveLadder();
    await fixture.whenStable();
    expect(root.querySelector('[data-ladder-refusal]')?.textContent).toContain('sort des bornes');
    expect(root.querySelector('[data-manual-refusal]')).toBeNull();
    expect(panel.drafts()[0]?.price).toBe('99');
    expect(close).not.toHaveBeenCalled();
  });
});
