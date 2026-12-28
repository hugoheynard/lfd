import { inputBinding, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { FolieEventPublicTicketView, FolieEventTableView } from '@lfd/folie-event-contracts';

import { mount } from '../../shared/table/table-testing';
import { TableSection } from './table-section';

const URL = '/api/lfd/folie-event/public/tickets/table';
const TOKEN = 'reg_1.empreinte';
const DAY_MS = 86_400_000;
const inDays = (days: number): string => new Date(Date.now() + days * DAY_MS).toISOString();

const ticket = (id: string): FolieEventPublicTicketView => ({
  id,
  code: `CODE-${id}`,
  state: 'valid',
  eventTitle: { fr: 'La Soirée' },
  startsAt: inDays(5),
  venueName: null,
  ticketTypeName: { fr: 'Dîner' },
  priceCents: 0,
  mention: 'free',
  organizer: 'Arcs',
  qr: 'q',
  cancelledAt: null,
  enteredAt: null,
  transfer: null,
  resale: null,
});

const table = (over: Partial<FolieEventTableView> = {}): FolieEventTableView => ({
  open: true,
  closesAt: inDays(3),
  servesMeal: true,
  answersOpen: true,
  code: null,
  partySize: null,
  request: 'none',
  guests: [
    { ticketId: 't1', name: 'Léo', answered: true },
    { ticketId: 't2', name: null, answered: false },
  ],
  celebration: null,
  ...over,
});

function open(...tickets: FolieEventPublicTicketView[]) {
  const mine = signal<readonly FolieEventPublicTicketView[]>(tickets);
  const screen = mount(TableSection, [
    inputBinding('token', () => TOKEN),
    inputBinding('tickets', mine),
  ]);
  return { ...screen, mine };
}

describe('votre table', () => {
  it('sans plan, n’affiche rien, pas même une erreur', async () => {
    const { host, http, settled } = open(ticket('t1'));
    http.expectOne(URL).flush({ message: 'Pas de table.' }, { status: 404, statusText: 'x' });
    await settled();
    expect(host.textContent.trim()).toBe('');
  });

  it('lit la table par l’en-tête, dit la date limite et un billet par convive', async () => {
    const { host, http, settled } = open(ticket('t1'), ticket('t2'));
    const sent = http.expectOne(URL);
    expect(sent.request.headers.get('x-folie-event-access-token')).toBe(TOKEN);
    sent.flush(table());
    await settled();
    expect(host.querySelector('[data-deadline]')?.textContent).toContain('jusqu’au');
    expect(host.querySelectorAll('app-guest-row')).toHaveLength(2);
    expect(host.textContent).toContain('Billet CODE-t2 · Dîner');
    expect(host.querySelectorAll('[data-answered]')).toHaveLength(2);
  });

  it('les réponses en ligne fermées, ne parle de la réponse de personne', async () => {
    const { host, http, settled } = open(ticket('t1'));
    http.expectOne(URL).flush(table({ answersOpen: false }));
    await settled();
    expect(host.textContent).not.toMatch(/répondu/u);
  });

  it('la date limite passée, tout se lit et plus rien ne se change', async () => {
    const { host, http, settled } = open(ticket('t1'));
    http.expectOne(URL).flush(table({ open: false, closesAt: inDays(-1), code: 'ABCD2345' }));
    await settled();
    expect(host.querySelector('[data-closed]')?.textContent).toContain(
      'L’équipe peut encore changer',
    );
    expect(host.textContent).toContain('ABCD-2345');
    expect(host.querySelectorAll('button, input, textarea')).toHaveLength(0);
  });

  it('un billet entré garde son nom', async () => {
    const { host, http, settled } = open({ ...ticket('t1'), state: 'used' });
    http
      .expectOne(URL)
      .flush(table({ guests: [{ ticketId: 't1', name: 'Léo', answered: false }] }));
    await settled();
    expect(host.querySelector('app-guest-row button')).toBeNull();
  });

  it('se relit avec les billets, et une relecture en panne garde l’écran', async () => {
    const { host, http, settled, mine } = open(ticket('t1'), ticket('t2'));
    http.expectOne(URL).flush(table());
    await settled();
    mine.set([ticket('t1')]);
    TestBed.tick();
    http.expectOne(URL).flush(null, { status: 503, statusText: 'x' });
    await settled();
    expect(host.querySelectorAll('app-guest-row')).toHaveLength(2);
    expect(host.querySelector('[data-table-failure]')).not.toBeNull();
  });
});
