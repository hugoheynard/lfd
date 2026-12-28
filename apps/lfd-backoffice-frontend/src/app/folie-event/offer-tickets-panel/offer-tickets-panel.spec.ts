import { TestBed } from '@angular/core/testing';
import type {
  FolieEventSessionView,
  FolieEventTicketTypeView,
  OfferFolieEventTicketsPayload,
} from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { event, notifyDouble, refusal } from '../__tests__/fixtures';
import { TicketingService } from '../data/ticketing.service';
import { OfferTicketsPanel } from './offer-tickets-panel';

function session(id: string): FolieEventSessionView {
  return {
    id,
    day: '2030-01-10',
    startTime: '22:00',
    durationMinutes: 240,
    doorsMinutesBefore: 30,
    capacity: 100,
    startsAt: '2030-01-10T21:00:00.000Z',
    endsAt: '2030-01-11T01:00:00.000Z',
    exceedsVenue: false,
  };
}

function ticketType(id: string): FolieEventTicketTypeView {
  return {
    id,
    name: { fr: `Tarif ${id}` },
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
  };
}

async function render(sessions = [session('s_1')], types = [ticketType('tt_1')]) {
  const offer = vi.fn(
    async (_id: string, payload: OfferFolieEventTicketsPayload, _key: string) => ({
      ticketIds: payload.recipients.flatMap(({ count }) =>
        Array.from({ length: count }, () => 'tk'),
      ),
    }),
  );
  const close = vi.fn();
  const { notify, provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provider,
      { provide: FoldPanelRef, useValue: { close } },
      { provide: TicketingService, useValue: { offer } },
    ],
  });
  const fixture = TestBed.createComponent(OfferTicketsPanel);
  fixture.componentRef.setInput('data', {
    event: event({ status: 'published', sessions, ticketTypes: types }),
  });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, offer, close, notify };
}

describe('OfferTicketsPanel', () => {
  it('une séance et un tarif seuls se choisissent seuls ; le motif reste à choisir', async () => {
    const { panel } = await render();
    panel.name.set('Ada');
    panel.email.set('ada@test.fr');
    expect(panel.canSubmit()).toBe(false);
    panel.reason.set('press');
    expect(panel.payload()).toEqual({
      sessionId: 's_1',
      ticketTypeId: 'tt_1',
      reason: 'press',
      note: '',
      recipients: [{ name: 'Ada', email: 'ada@test.fr', language: 'fr', count: 1 }],
    });
  });

  it('deux séances : il faut en choisir une', async () => {
    const { panel } = await render([session('s_1'), session('s_2')]);
    panel.reason.set('artist');
    panel.name.set('Ada');
    panel.email.set('ada@test.fr');
    expect(panel.canSubmit()).toBe(false);
    panel.sessionId.set('s_2');
    expect(panel.payload()?.sessionId).toBe('s_2');
  });

  it('une liste avec une ligne illisible ne part pas, et la nomme', async () => {
    const { fixture, panel, root } = await render();
    panel.reason.set('partner');
    panel.mode.set('list');
    panel.list.set('Ada;ada@test.fr\nAlan sans adresse');
    await fixture.whenStable();
    expect(panel.canSubmit()).toBe(false);
    expect(root.querySelector('[data-unreadable]')?.textContent).toContain('2');
    panel.list.set('Ada;ada@test.fr\nAlan;alan@test.fr');
    panel.count.set(2);
    expect(panel.payload()?.recipients).toEqual([
      { name: 'Ada', email: 'ada@test.fr', language: 'fr', count: 2 },
      { name: 'Alan', email: 'alan@test.fr', language: 'fr', count: 2 },
    ]);
  });

  it('plus de 500 personnes ne partent pas', async () => {
    const { panel } = await render();
    panel.reason.set('other');
    panel.mode.set('list');
    panel.list.set(Array.from({ length: 501 }, (_, i) => `P${i};p${i}@test.fr`).join('\n'));
    expect(panel.tooMany()).toBe(true);
    expect(panel.canSubmit()).toBe(false);
  });

  it('envoie sous une clé d’intention, et ferme sur le nombre de billets émis', async () => {
    const { panel, offer, close, notify } = await render();
    panel.reason.set('press');
    panel.name.set('Ada');
    panel.email.set('ada@test.fr');
    panel.count.set(2);
    await panel.submit();
    expect(offer).toHaveBeenCalledOnce();
    expect(offer.mock.calls[0]?.[2]).toMatch(/.+/u);
    expect(notify.success).toHaveBeenCalledWith('2 billets offerts.');
    expect(close).toHaveBeenCalledExactlyOnceWith(2);
  });

  it('un réessai après un refus rejoue la même clé ; le refus s’affiche tel quel', async () => {
    const { fixture, panel, root, offer, close } = await render();
    offer.mockRejectedValueOnce(refusal('Le quota d’offerts est atteint : 10 sur 10.'));
    panel.reason.set('press');
    panel.name.set('Ada');
    panel.email.set('ada@test.fr');
    await panel.submit();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('quota d’offerts');
    expect(close).not.toHaveBeenCalled();
    await panel.submit();
    expect(offer.mock.calls[1]?.[2]).toBe(offer.mock.calls[0]?.[2]);
  });
});
