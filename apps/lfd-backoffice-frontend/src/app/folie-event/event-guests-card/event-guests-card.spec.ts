import { TestBed } from '@angular/core/testing';
import type { FolieEventGuestsPageView } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { event, guest, guestTicket, settle } from '../__tests__/fixtures';
import { type GuestsQuery, TicketingService } from '../data/ticketing.service';
import { CancelTicketPanel } from '../cancel-ticket-panel/cancel-ticket-panel';
import { OfferTicketsPanel } from '../offer-tickets-panel/offer-tickets-panel';
import { EventGuestsCard, GUESTS_PAGE_SIZE } from './event-guests-card';

const PAGE: FolieEventGuestsPageView = {
  items: [
    guest({
      tickets: [
        guestTicket(),
        guestTicket({ id: 'tk_2', state: 'cancelled', cancelledAt: '2030-01-03T10:00:00.000Z' }),
      ],
    }),
    guest({ kind: 'offer', id: 'off_1', name: 'Alan', email: 'alan@test.fr' }),
  ],
  total: 45,
  offset: 0,
  limit: GUESTS_PAGE_SIZE,
};

const READY = {
  sessions: [
    {
      id: 's_1',
      day: '2030-01-10',
      startTime: '22:00',
      durationMinutes: 240,
      doorsMinutesBefore: 30,
      capacity: 100,
      startsAt: '2030-01-10T21:00:00.000Z',
      endsAt: '2030-01-11T01:00:00.000Z',
      exceedsVenue: false,
    },
  ],
  ticketTypes: [
    {
      id: 'tt_1',
      name: { fr: 'Entrée' },
      priceCents: 0,
      quota: null,
      maxPerOrder: 4,
      salesOpenAt: null,
      salesCloseAt: null,
    },
  ],
};

async function render(canWrite: boolean, closedWith?: unknown) {
  const guests = vi.fn(async (_id: string, _query: GuestsQuery) => PAGE);
  const open = vi.fn(() => ({ closed: Promise.resolve(closedWith) }));
  TestBed.configureTestingModule({
    providers: [
      { provide: TicketingService, useValue: { guests } },
      { provide: FoldPanelHostService, useValue: { open } },
    ],
  });
  const fixture = TestBed.createComponent(EventGuestsCard);
  fixture.componentRef.setInput('event', event({ status: 'published', ...READY }));
  fixture.componentRef.setInput('canWrite', canWrite);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, card: fixture.componentInstance, root, guests, open, changed };
}

describe('EventGuestsCard', () => {
  it('liste les personnes et leurs billets ; seul un billet valide s’annule', async () => {
    const { root } = await render(true);
    expect(root.querySelectorAll('[data-guest]')).toHaveLength(2);
    expect(root.querySelectorAll('[data-ticket]')).toHaveLength(3);
    expect(root.querySelectorAll('[data-cancel]')).toHaveLength(2);
    expect(root.querySelector('[data-offer]')).not.toBeNull();
  });

  it('sans le droit d’écrire : ni offrir, ni annuler', async () => {
    const { root } = await render(false);
    expect(root.querySelector('[data-cancel]')).toBeNull();
    expect(root.querySelector('[data-offer]')).toBeNull();
  });

  it('une recherche repart de la première page', async () => {
    const { fixture, card, guests } = await render(false);
    card.page.set(3);
    await fixture.whenStable();
    expect(guests).toHaveBeenLastCalledWith('ev_1', { q: '', offset: 40, limit: GUESTS_PAGE_SIZE });
    card.find('ada');
    await fixture.whenStable();
    expect(guests).toHaveBeenLastCalledWith('ev_1', {
      q: 'ada',
      offset: 0,
      limit: GUESTS_PAGE_SIZE,
    });
  });

  it('un billet annulé prévient la fiche ; un panneau refermé sans geste, non', async () => {
    const done = await render(true, true);
    await done.card.cancel('Ada', guestTicket());
    expect(done.open).toHaveBeenCalledWith(CancelTicketPanel, expect.anything());
    expect(done.changed).toHaveBeenCalledOnce();
    TestBed.resetTestingModule();
    const dismissed = await render(true, undefined);
    await dismissed.card.offer();
    expect(dismissed.open).toHaveBeenCalledWith(OfferTicketsPanel, expect.anything());
    expect(dismissed.changed).not.toHaveBeenCalled();
  });
});
