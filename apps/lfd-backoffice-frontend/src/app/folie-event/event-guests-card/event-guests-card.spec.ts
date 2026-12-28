import { TestBed } from '@angular/core/testing';
import type {
  FolieEventGuestsPageView,
  FolieEventGuestView,
  FolieEventPurchaseState,
} from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { event, guest, guestTicket, settle, notifyDouble } from '../__tests__/fixtures';
import { type GuestsQuery, TicketingService } from '../data/ticketing.service';
import { AttributeTicketPanel } from '../attribute-ticket-panel/attribute-ticket-panel';
import { CancelTicketPanel } from '../cancel-ticket-panel/cancel-ticket-panel';
import { OfferTicketsPanel } from '../offer-tickets-panel/offer-tickets-panel';
import { RefundPurchasePanel } from '../refund-purchase-panel/refund-purchase-panel';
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
      vatRatePercent: null,
      resolvedVatRatePercent: null,
      floorCents: null,
      ceilingCents: null,
      hidden: false,
      steps: [],
    },
  ],
};

async function render(
  canWrite: boolean,
  closedWith?: unknown,
  { items = PAGE.items, canRefund = false }: Scene = {},
) {
  const guests = vi.fn(async (_id: string, _query: GuestsQuery) => ({ ...PAGE, items }));
  const guestsFile = vi.fn(async (_id: string) => new Blob(['x']));
  const open = vi.fn(() => ({ closed: Promise.resolve(closedWith) }));
  TestBed.configureTestingModule({
    providers: [
      notifyDouble().provider,
      { provide: TicketingService, useValue: { guests, guestsFile } },
      { provide: FoldPanelHostService, useValue: { open } },
    ],
  });
  const fixture = TestBed.createComponent(EventGuestsCard);
  fixture.componentRef.setInput('event', event({ status: 'published', ...READY }));
  fixture.componentRef.setInput('canWrite', canWrite);
  fixture.componentRef.setInput('canRefund', canRefund);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, card: fixture.componentInstance, root, guests, guestsFile, open, changed };
}

interface Scene {
  readonly items?: FolieEventGuestsPageView['items'];
  readonly canRefund?: boolean;
}

function buyer(state: FolieEventPurchaseState): FolieEventGuestView {
  return guest({ kind: 'purchase', id: `pu_${state}`, purchase: { state, totalCents: 3000 } });
}

const plain = (text: string | null | undefined) => (text ?? '').replace(/\s/gu, ' ');

describe('EventGuestsCard', () => {
  it('liste les personnes et leurs billets ; seul un billet valide s’annule', async () => {
    const { root } = await render(true);
    expect(root.querySelectorAll('[data-guest]')).toHaveLength(2);
    expect(root.querySelectorAll('[data-ticket]')).toHaveLength(3);
    expect(root.querySelectorAll('[data-cancel]')).toHaveLength(2);
    expect(root.querySelector('[data-offer]')).not.toBeNull();
  });

  it('le nom de qui vient se lit sur son billet, et se change sans prévenir la fiche', async () => {
    const marie = guestTicket({ attendee: { name: 'Marie Curie', email: null } });
    const { root, card, open, guests, changed } = await render(true, true, {
      items: [guest({ tickets: [guestTicket(), marie] })],
    });
    const named = [...root.querySelectorAll('[data-attendee]')].map((el) => el.textContent.trim());
    expect(named).toEqual(['Pour Marie Curie']);
    const before = guests.mock.calls.length;
    await card.attribute(guest(), marie);
    expect(open).toHaveBeenCalledExactlyOnceWith(AttributeTicketPanel, {
      data: { holder: 'Ada Lovelace', ticket: marie },
    });
    expect(guests).toHaveBeenCalledTimes(before + 1);
    expect(changed).not.toHaveBeenCalled();
  });

  it('un billet donné dit « Donné », et le neuf dit à qui', async () => {
    const { root } = await render(true, true, {
      items: [
        guest({
          tickets: [
            guestTicket({ state: 'cancelled', given: true }),
            guestTicket({
              id: 'tk_2',
              holder: { name: 'Paul Roy', email: 'paul@exemple.fr' },
            }),
          ],
        }),
      ],
    });
    const [old, fresh] = [...root.querySelectorAll('[data-ticket]')];
    expect(old?.querySelector('[data-ticket-state]')?.textContent).toContain('Donné');
    expect(fresh?.querySelector('[data-holder]')?.textContent).toBe(
      'Donné à Paul Roy (paul@exemple.fr)',
    );
  });

  it('sans le droit d’écrire : ni offrir, ni attribuer, ni annuler', async () => {
    const { root } = await render(false);
    expect(root.querySelector('[data-attribute]')).toBeNull();
    expect(root.querySelector('[data-cancel]')).toBeNull();
    expect(root.querySelector('[data-resend]')).toBeNull();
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
    await done.card.cancel(guest(), guestTicket());
    expect(done.open).toHaveBeenCalledWith(CancelTicketPanel, expect.anything());
    expect(done.changed).toHaveBeenCalledOnce();
    TestBed.resetTestingModule();
    const dismissed = await render(true, undefined);
    await dismissed.card.offer();
    expect(dismissed.open).toHaveBeenCalledWith(OfferTicketsPanel, expect.anything());
    expect(dismissed.changed).not.toHaveBeenCalled();
  });

  /** Régression : un billet entré à la porte s'affichait « Annulé ». */
  it('un billet entré se lit « Entré », et ne s’annule plus', async () => {
    const { root } = await render(true, undefined, {
      items: [guest({ tickets: [guestTicket({ state: 'used' })] })],
    });
    expect(root.querySelector('[data-ticket-state]')?.textContent).toContain('Entré');
    expect(root.querySelector('[data-cancel]')).toBeNull();
  });

  it('une commande payée dit son montant ; son état ne se signale que s’il sort de l’ordinaire', async () => {
    const { root } = await render(false, undefined, {
      items: [buyer('paid'), buyer('paid_unfulfilled'), buyer('refunded')],
      canRefund: true,
    });
    const [paid, unfulfilled, refunded] = [...root.querySelectorAll('[data-guest]')];
    expect(plain(paid?.textContent)).toContain('Payé 30,00 € le');
    expect(paid?.querySelector('[data-purchase-state]')).toBeNull();
    expect(paid?.querySelector('[data-refund]')).not.toBeNull();
    expect(unfulfilled?.textContent).toContain('Payée sans place');
    expect(unfulfilled?.querySelector('[data-refund]')).not.toBeNull();
    expect(refunded?.textContent).toContain('Remboursée');
    expect(refunded?.querySelector('[data-refund]')).toBeNull();
  });

  it('sans le droit des remboursements, pas de « Rembourser »', async () => {
    const { root } = await render(true, undefined, { items: [buyer('paid')] });
    expect(root.querySelector('[data-refund]')).toBeNull();
  });

  it('rembourser ouvre le panneau, et prévient la fiche', async () => {
    const { card, open, changed } = await render(false, true, { canRefund: true });
    await card.refund(buyer('paid'));
    expect(open).toHaveBeenCalledExactlyOnceWith(RefundPurchasePanel, {
      data: { purchaseId: 'pu_paid', buyerName: 'Ada Lovelace' },
    });
    expect(changed).toHaveBeenCalledOnce();
  });

  it('annuler un billet payé le dit au panneau', async () => {
    const { card, open } = await render(true);
    await card.cancel(buyer('paid'), guestTicket());
    expect(open).toHaveBeenCalledExactlyOnceWith(CancelTicketPanel, {
      data: { holder: 'Ada Lovelace', ticket: guestTicket(), paid: true },
    });
  });

  it('exporte toute la liste, sous le numéro de l’événement ; un refus se lit', async () => {
    const { fixture, card, root, guestsFile } = await render(false);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });
    root.querySelector<HTMLButtonElement>('[data-download]')?.click();
    await settle();
    expect(guestsFile).toHaveBeenCalledExactlyOnceWith(event({}).id);
    expect(names).toEqual([`inscrits-${event({}).number}.csv`]);

    guestsFile.mockRejectedValueOnce(new Error('coupé'));
    await card.download();
    await fixture.whenStable();
    expect(plain(root.querySelector('[data-download-error]')?.textContent)).toContain(
      'n’a pas pu être téléchargée',
    );
  });
});
