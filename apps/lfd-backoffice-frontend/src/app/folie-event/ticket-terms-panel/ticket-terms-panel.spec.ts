import { TestBed } from '@angular/core/testing';
import type { SetFolieEventTicketTypesPayload } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { ticketType } from '../__tests__/after-sale-fixtures';
import { event, notifyDouble, refusal } from '../__tests__/fixtures';
import { rankStep } from '../__tests__/sale-fixtures';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { TicketTermsPanel } from './ticket-terms-panel';

const OTHER = ticketType(0, { quota: 20, vatRatePercent: 10, hidden: true });
const TYPE = ticketType(1500, {
  name: { fr: 'Entrée', en: 'Entry' },
  resolvedVatRatePercent: 5.5,
  steps: [rankStep('s_1', 101, 2000)],
});

async function render() {
  const setTicketTypes = vi.fn(
    async (_id: string, _payload: SetFolieEventTicketTypesPayload): Promise<void> => undefined,
  );
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      notifyDouble().provider,
      { provide: FoldPanelRef, useValue: { close } },
      { provide: TicketedEventsService, useValue: { setTicketTypes } },
    ],
  });
  const fixture = TestBed.createComponent(TicketTermsPanel);
  fixture.componentRef.setInput('data', {
    event: event({ ticketTypes: [OTHER, TYPE] }),
    type: TYPE,
  });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, setTicketTypes, close };
}

describe('TicketTermsPanel', () => {
  it('renvoie tous les tarifs, un seul changé, sans échelle ni taux calculé', async () => {
    const { panel, setTicketTypes, close } = await render();
    panel.set({ rate: '20', floor: '10', ceiling: '30,50', hidden: true });
    await panel.submit();
    const kept = { maxPerOrder: 6, salesOpenAt: null, salesCloseAt: null };
    expect(setTicketTypes).toHaveBeenCalledOnce();
    // `toStrictEqual` : un champ de trop serait refusé par l'API.
    expect(setTicketTypes.mock.lastCall).toStrictEqual([
      'ev_1',
      {
        version: 7,
        ticketTypes: [
          {
            ...kept,
            id: 'tt_0',
            name: { fr: 'Entrée' },
            priceCents: 0,
            quota: 20,
            vatRatePercent: 10,
            floorCents: null,
            ceilingCents: null,
            hidden: true,
          },
          {
            ...kept,
            id: 'tt_1500',
            name: { fr: 'Entrée', en: 'Entry' },
            priceCents: 1500,
            quota: null,
            vatRatePercent: 20,
            floorCents: 1000,
            ceilingCents: 3050,
            hidden: true,
          },
        ],
      },
    ]);
    expect(close).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('rien ne part sans changement, ni avec un montant illisible', async () => {
    const { panel } = await render();
    expect(panel.canSubmit()).toBe(false);
    panel.set({ floor: 'dix' });
    expect(panel.canSubmit()).toBe(false);
    panel.set({ floor: '10' });
    expect(panel.canSubmit()).toBe(true);
  });

  it('un refus reste dans le panneau, la saisie avec', async () => {
    const { fixture, panel, root, setTicketTypes, close } = await render();
    setTicketTypes.mockRejectedValueOnce(refusal('Le plancher dépasse le plafond.'));
    panel.set({ floor: '40' });
    await panel.submit();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain(
      'Le plancher dépasse le plafond.',
    );
    expect(panel.draft().floor).toBe('40');
    expect(close).not.toHaveBeenCalled();
  });
});
