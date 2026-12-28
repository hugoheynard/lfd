import { TestBed } from '@angular/core/testing';
import type { OpenFolieEventOfferLinkPayload } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { event, notifyDouble, refusal } from '../__tests__/fixtures';
import { TicketingService } from '../data/ticketing.service';
import { OfferLinkPanel } from './offer-link-panel';

const SESSION = {
  id: 's_1',
  day: '2030-01-10',
  startTime: '22:00',
  durationMinutes: 240,
  doorsMinutesBefore: 30,
  capacity: 100,
  startsAt: '2030-01-10T21:00:00.000Z',
  endsAt: '2030-01-11T01:00:00.000Z',
  exceedsVenue: false,
};
const TICKET_TYPE = {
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
};

async function render() {
  const openOfferLink = vi.fn(
    async (_id: string, _payload: OpenFolieEventOfferLinkPayload, _key: string) => ({ id: 'l_1' }),
  );
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      notifyDouble().provider,
      { provide: TicketingService, useValue: { openOfferLink } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(OfferLinkPanel);
  fixture.componentRef.setInput('data', {
    event: event({ status: 'published', sessions: [SESSION], ticketTypes: [TICKET_TYPE] }),
  });
  await fixture.whenStable();
  return { fixture, panel: fixture.componentInstance, openOfferLink, close };
}

describe('OfferLinkPanel', () => {
  it('une séance et un tarif seuls se choisissent ; il manque le motif et la fin', async () => {
    const { panel, openOfferLink, close } = await render();
    expect(panel.canSubmit()).toBe(false);
    panel.reason.set('partner');
    panel.expiresOn.set('2030-01-09');
    panel.note.set(' Pour Ricard ');
    await panel.submit();
    expect(openOfferLink).toHaveBeenCalledExactlyOnceWith(
      'ev_1',
      {
        sessionId: 's_1',
        ticketTypeId: 'tt_1',
        reason: 'partner',
        note: 'Pour Ricard',
        maxClaims: 10,
        expiresOn: '2030-01-09',
      },
      expect.any(String),
    );
    expect(close).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('un refus se lit, et le panneau reste ouvert', async () => {
    const { fixture, panel, openOfferLink, close } = await render();
    openOfferLink.mockRejectedValueOnce(refusal('Déjà passé.'));
    panel.reason.set('press');
    panel.expiresOn.set('2020-01-01');
    await panel.submit();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('Déjà passé.');
    expect(close).not.toHaveBeenCalled();
  });
});
