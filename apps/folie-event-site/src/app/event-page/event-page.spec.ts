import type { FolieEventLiveSaleView, FolieEventPublicEventView } from '@lfd/folie-event-contracts';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import type { EventReading } from '../event.views';
import { EventPage } from './event-page';

const HOUR_MS = 3_600_000;
const STARTS = Date.now() + 24 * HOUR_MS;
const SALE_URL = '/api/lfd/folie-event/public/events/soiree/availability';

const EVENING: FolieEventPublicEventView = {
  slug: 'soiree',
  status: 'published',
  title: { fr: 'La Soirée' },
  text: null,
  posterUrl: null,
  venue: null,
  sessions: [
    {
      id: 's',
      doorsAt: new Date(STARTS - HOUR_MS).toISOString(),
      startsAt: new Date(STARTS).toISOString(),
      endsAt: new Date(STARTS + HOUR_MS).toISOString(),
    },
  ],
  ticketTypes: [
    { id: 'a', name: { fr: 'Entrée' }, maxPerOrder: 6, salesOpenAt: null, salesCloseAt: null },
    { id: 'b', name: { fr: 'Table' }, maxPerOrder: 6, salesOpenAt: null, salesCloseAt: null },
  ],
};

const OFFER = { id: 'a', priceCents: 2050, leftAtPrice: null, remaining: 3, onSale: true };

function create(event: EventReading) {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(EventPage);
  fixture.componentRef.setInput('event', event);
  fixture.detectChanges();
  TestBed.tick();
  const host: HTMLElement = fixture.nativeElement;
  return { fixture, host, http: TestBed.inject(HttpTestingController) };
}

async function selling(over: Partial<FolieEventLiveSaleView>) {
  const { fixture, host, http } = create({ kind: 'found', event: EVENING });
  const sale: FolieEventLiveSaleView = {
    status: 'published',
    sessions: [],
    ticketTypes: [],
    ...over,
  };
  http.expectOne(SALE_URL).flush(sale);
  await fixture.whenStable();
  return { host, rows: [...host.querySelectorAll('li')] };
}

describe("la page d'une soirée", () => {
  it('affiche le prix du moment, et « Complet » sur un tarif sans place', async () => {
    const { rows } = await selling({
      ticketTypes: [OFFER, { ...OFFER, id: 'b', remaining: 0 }],
    });
    expect(rows[0]?.textContent).toMatch(/20,50\s€/u);
    expect(rows[0]?.textContent).not.toContain('à partir de');
    expect(rows[1]?.textContent).toContain('Complet');
    expect(rows[1]?.querySelector('button')?.disabled).toBe(true);
  });

  it('dit « à partir de » quand une commande peut passer la marche suivante', async () => {
    const { rows } = await selling({
      ticketTypes: [
        { ...OFFER, leftAtPrice: 5 },
        { ...OFFER, id: 'b', leftAtPrice: 6 },
      ],
    });
    expect(rows[0]?.textContent).toContain('à partir de');
    expect(rows[1]?.textContent).not.toContain('à partir de');
  });

  it("l'état lu à l'instant l'emporte sur la page gardée", async () => {
    const { host, rows } = await selling({
      status: 'cancelled',
      ticketTypes: [{ ...OFFER, onSale: false }],
    });
    expect(host.textContent).toContain('Cette soirée est annulée');
    expect(rows[0]?.querySelector('button')?.disabled).toBe(true);
  });

  it("dit qu'une soirée absente n'existe pas, sans rien demander", () => {
    const { host, http } = create({ kind: 'missing' });
    expect(host.textContent).toContain('Page introuvable');
    http.expectNone(SALE_URL);
  });

  it("ne dit pas qu'une soirée n'existe pas quand l'API est en panne", () => {
    const { host } = create({ kind: 'unreadable' });
    expect(host.textContent).toContain('Réessayez dans une minute');
    expect(host.textContent).not.toContain('Page introuvable');
  });
});
