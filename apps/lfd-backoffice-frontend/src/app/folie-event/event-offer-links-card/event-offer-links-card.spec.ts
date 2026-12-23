import { TestBed } from '@angular/core/testing';
import type { FolieEventEventStatus, FolieEventOfferLinkView } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { event, notifyDouble, refusal, settle } from '../__tests__/fixtures';
import { plain } from '../__tests__/refund-fixtures';
import { TicketingService } from '../data/ticketing.service';
import { EventOfferLinksCard } from './event-offer-links-card';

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

const LINK: FolieEventOfferLinkView = {
  id: 'l_1',
  sessionId: 's_1',
  ticketTypeId: 'tt_1',
  reason: 'partner',
  note: 'Pour Ricard',
  maxClaims: 10,
  claimed: 3,
  expiresAt: '2090-01-09T23:00:00.000Z',
  createdBy: 'Marie Blanc',
  createdAt: '2030-01-01T10:00:00.000Z',
  closedAt: null,
  url: 'https://site.test/billets/invitation#l_1.sceau',
};

async function render(
  links: readonly FolieEventOfferLinkView[],
  { status = 'published' as FolieEventEventStatus, canWrite = true } = {},
) {
  const offerLinks = vi.fn(async (_id: string) => links);
  const closeOfferLink = vi.fn(async (_id: string): Promise<void> => undefined);
  const open = vi.fn(() => ({ closed: Promise.resolve(true) }));
  TestBed.configureTestingModule({
    providers: [
      notifyDouble().provider,
      { provide: TicketingService, useValue: { offerLinks, closeOfferLink } },
      { provide: FoldPanelHostService, useValue: { open } },
    ],
  });
  const fixture = TestBed.createComponent(EventOfferLinksCard);
  fixture.componentRef.setInput(
    'event',
    event({ status, sessions: [SESSION], ticketTypes: [TICKET_TYPE] }),
  );
  fixture.componentRef.setInput('canWrite', canWrite);
  const redraw = async () => {
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
  };
  await redraw();
  const root = fixture.nativeElement as HTMLElement;
  return { card: fixture.componentInstance, root, redraw, offerLinks, closeOfferLink };
}

describe('EventOfferLinksCard', () => {
  it('dit ce qui est pris, jusqu’à quel jour inclus, et montre l’adresse', async () => {
    const { root } = await render([LINK]);
    const text = plain(root.querySelector('[data-link]'));
    expect(text).toContain('3 sur 10 prises');
    // Minuit à Paris, le 10 : le dernier jour est le 9.
    expect(text).toContain('Jusqu’au 9 janvier 2090 inclus');
    expect(text).toContain('Ouvert');
    expect(root.querySelector('[data-url]')?.textContent).toBe(LINK.url);
  });

  it('plein, fini ou fermé, le dit ; fermé, plus rien à y faire', async () => {
    const { root } = await render([
      { ...LINK, id: 'a', claimed: 10 },
      { ...LINK, id: 'b', expiresAt: '2020-01-01T00:00:00.000Z' },
      { ...LINK, id: 'c', closedAt: LINK.createdAt, url: null },
    ]);
    expect([...root.querySelectorAll('[data-state]')].map(plain)).toEqual([
      'Complet',
      'Terminé',
      'Fermé',
    ]);
    expect(root.querySelectorAll('[data-close]')).toHaveLength(2);
  });

  it('fermer relit la liste ; un refus se lit', async () => {
    const { card, root, redraw, offerLinks, closeOfferLink } = await render([LINK]);
    await card.close(LINK);
    expect(closeOfferLink).toHaveBeenCalledExactlyOnceWith('l_1');
    expect(offerLinks).toHaveBeenCalledTimes(2);
    closeOfferLink.mockRejectedValueOnce(refusal('Panne.'));
    await card.close(LINK);
    await redraw();
    expect(plain(root.querySelector('[data-refusal]'))).toContain('Panne.');
  });

  it('en brouillon ou en lecture seule, on n’en crée pas', async () => {
    expect((await render([], { status: 'draft' })).root.querySelector('[data-open]')).toBeNull();
    TestBed.resetTestingModule();
    const { root } = await render([LINK], { canWrite: false });
    expect(root.querySelector('[data-open], [data-close], [data-copy]')).toBeNull();
  });
});
