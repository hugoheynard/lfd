import { TestBed } from '@angular/core/testing';
import type { FolieEventTicketTypeView } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { ticketType } from '../__tests__/after-sale-fixtures';
import { event } from '../__tests__/fixtures';
import { dateStep, rankStep } from '../__tests__/sale-fixtures';
import { PriceLadderPanel } from '../price-ladder-panel/price-ladder-panel';
import { TicketTermsPanel } from '../ticket-terms-panel/ticket-terms-panel';
import { SalePricesCard } from './sale-prices-card';

async function render(ticketTypes: readonly FolieEventTicketTypeView[], editable = true) {
  const open = vi.fn((): { closed: Promise<true | undefined> } => ({
    closed: Promise.resolve(true),
  }));
  TestBed.configureTestingModule({
    providers: [{ provide: FoldPanelHostService, useValue: { open } }],
  });
  const held = event({ ticketTypes });
  const fixture = TestBed.createComponent(SalePricesCard);
  fixture.componentRef.setInput('event', held);
  fixture.componentRef.setInput('editable', editable);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const text = (selector: string) =>
    (root.querySelector(selector)?.textContent ?? '').replace(/\s+/gu, ' ');
  return { fixture, card: fixture.componentInstance, root, text, open, changed, held };
}

describe('SalePricesCard', () => {
  it('dit le départ, le prix à la main, le taux qui s’applique, les bornes et les marches', async () => {
    const { root, text } = await render([
      ticketType(1500, {
        resolvedVatRatePercent: 5.5,
        floorCents: 1000,
        hidden: true,
        steps: [rankStep('s_1', 101, 2000), dateStep('s_2', 2500), dateStep('m_1', 1800, true)],
      }),
    ]);
    expect(text('[data-base]')).toContain('15,00 €');
    expect(text('[data-manual]')).toContain('18,00 €');
    expect(text('[data-rate]')).toContain('5,5 %');
    expect(text('[data-floor]')).toContain('10,00 €');
    expect(text('[data-ceiling]')).toContain('Pas de limite');
    expect(root.querySelector('[data-hidden]')).not.toBeNull();
    expect(root.querySelectorAll('[data-steps] li')).toHaveLength(2);
    expect(text('[data-steps]')).toContain('dès le 101e billet : 20,00 €');
    expect(text('[data-steps]')).toContain('à 22:00 : 25,00 €');
  });

  it('« aucun taux » n’alerte que pour un tarif payant', async () => {
    const paid = await render([ticketType(1500)]);
    expect(paid.root.querySelector('[data-no-rate]')).not.toBeNull();
    TestBed.resetTestingModule();
    const free = await render([ticketType(0)]);
    expect(free.root.querySelector('[data-no-rate]')).toBeNull();
  });

  it('un tarif gratuit n’a pas d’échelle ; en lecture seule, aucun bouton', async () => {
    const free = await render([ticketType(0)]);
    expect(free.root.querySelector('[data-terms]')).not.toBeNull();
    expect(free.root.querySelector('[data-ladder]')).toBeNull();
    TestBed.resetTestingModule();
    const reader = await render([ticketType(1500)], false);
    expect(reader.root.querySelector('[data-terms]')).toBeNull();
    expect(reader.root.querySelector('[data-ladder]')).toBeNull();
  });

  it('ouvre le bon panneau, et prévient seulement si quelque chose a changé', async () => {
    const type = ticketType(1500);
    const { card, open, changed, held } = await render([type]);
    await card.openTerms(type);
    expect(open).toHaveBeenLastCalledWith(TicketTermsPanel, { data: { event: held, type } });
    expect(changed).toHaveBeenCalledOnce();
    open.mockReturnValueOnce({ closed: Promise.resolve(undefined) });
    await card.openLadder(type);
    expect(open).toHaveBeenLastCalledWith(PriceLadderPanel, { data: { event: held, type } });
    expect(changed).toHaveBeenCalledOnce();
  });

  it('attend la relecture avant d’ouvrir un panneau', async () => {
    const type = ticketType(1500);
    const { fixture, card, root, open } = await render([type]);
    fixture.componentRef.setInput('waiting', true);
    await fixture.whenStable();
    expect(root.querySelector<HTMLButtonElement>('[data-terms]')?.disabled).toBe(true);
    await card.openLadder(type);
    expect(open).not.toHaveBeenCalled();
  });
});
