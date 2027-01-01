import type { FolieEventLiveSaleView, FolieEventPublicEventView } from '@lfd/folie-event-contracts';
import { NO_TERMS_OF_USE } from '../shared/terms/no-terms-of-use.fixture';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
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
  minimumAge: null,
  entryConditions: null,
  partners: [],
  posterColor: '#2350ff',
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

const OFFER = {
  id: 'a',
  priceCents: 2050,
  leftAtPrice: null,
  nextPriceCents: null,
  remaining: 3,
  onSale: true,
};

function create(event: EventReading) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      NO_TERMS_OF_USE,
      provideRouter([]),
    ],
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
    resales: [],
    ...over,
  };
  http.expectOne(SALE_URL).flush(sale);
  await fixture.whenStable();
  return { fixture, http, host, rows: [...host.querySelectorAll('li')] };
}

describe("la page d'une soirée", () => {
  it('affiche le prix du moment, et « Complet » sur un tarif sans place', async () => {
    const { rows } = await selling({
      ticketTypes: [OFFER, { ...OFFER, id: 'b', remaining: 0 }],
    });
    expect(rows[0]?.textContent).toMatch(/20,50\s€/u);
    expect(rows[0]?.textContent).not.toContain('à partir de');
    expect(rows[1]?.textContent).toContain('Complet');
    expect(rows[1]?.querySelector('fold-number-input')).toBeNull();
  });

  it('porte la couleur de son affiche', async () => {
    const { host } = await selling({});
    const ticket = host.querySelector<HTMLElement>('fold-ticket');
    expect(ticket?.style.getPropertyValue('--_cover')).toBe('#2350ff');
  });

  it('dit « à partir de » quand une commande peut passer la marche suivante', async () => {
    const { rows } = await selling({
      ticketTypes: [
        { ...OFFER, leftAtPrice: 5, nextPriceCents: 3500 },
        { ...OFFER, id: 'b', leftAtPrice: 6 },
      ],
    });
    expect(rows[0]?.textContent).toContain('à partir de');
    expect(rows[1]?.textContent).not.toContain('à partir de');
  });

  it('dit combien de places restent à ce prix, seulement quand il va changer', async () => {
    const { rows } = await selling({
      ticketTypes: [
        { ...OFFER, leftAtPrice: 5, nextPriceCents: 3500 },
        { ...OFFER, id: 'b' },
      ],
    });
    expect(rows[0]?.textContent).toMatch(/Encore 5 à ce prix, ensuite 35,00\s€/u);
    expect(rows[1]?.textContent).not.toContain('Encore');
  });

  it("l'état lu à l'instant l'emporte sur la page gardée", async () => {
    const { host, rows } = await selling({
      status: 'cancelled',
      ticketTypes: [{ ...OFFER, onSale: false }],
    });
    expect(host.textContent).toContain('Cette soirée est annulée');
    expect(rows[0]?.querySelector('fold-number-input')).toBeNull();
  });

  it("dit qu'une soirée absente n'existe pas, sans rien demander", () => {
    const { host, http } = create({ kind: 'missing' });
    expect(host.textContent).toContain('Page introuvable');
    http.expectNone(SALE_URL);
  });

  it("ne dit pas qu'une soirée n'existe pas quand l'API est en panne", () => {
    const { host } = create({ kind: 'unreadable' });
    expect(host.textContent).toContain('Réessaie dans une minute');
    expect(host.textContent).not.toContain('Page introuvable');
  });

  const FREE = { ...OFFER, priceCents: 0 };
  const OPEN = [{ id: 's', remaining: 5, open: true }];
  const REGISTER_URL = '/api/lfd/folie-event/public/events/soiree/registrations';

  function type(host: HTMLElement, selector: string, value: string): void {
    const field = host.querySelector<HTMLInputElement>(selector);
    if (field === null) {
      throw new Error(`champ absent : ${selector}`);
    }
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
  }

  it('une place payante se garde ici, et se paie ailleurs', async () => {
    const { fixture, host } = await selling({ sessions: OPEN, ticketTypes: [OFFER] });
    type(host, 'fold-number-input input', '2');
    await fixture.whenStable();
    expect(host.querySelector('app-purchase-form')).not.toBeNull();
    expect(host.querySelector('app-registration-form')).toBeNull();
  });

  it('réserve des places gratuites, et renvoie la même demande après une coupure', async () => {
    const { fixture, http, host } = await selling({ sessions: OPEN, ticketTypes: [FREE] });
    expect(host.querySelector('app-registration-form')).toBeNull();
    type(host, 'fold-number-input input', '2');
    await fixture.whenStable();
    type(host, 'input[autocomplete="name"]', ' Ana Lopez ');
    type(host, 'input[type="email"]', 'ana@example.fr');
    await fixture.whenStable();
    const submit = host.querySelector<HTMLButtonElement>('[data-submit]');
    expect(submit?.textContent).toContain('Réserver mes 2 places');

    submit?.click();
    const first = http.expectOne(REGISTER_URL);
    expect(first.request.body).toEqual({
      requestId: expect.any(String),
      sessionId: 's',
      lines: [{ ticketTypeId: 'a', count: 2 }],
      name: 'Ana Lopez',
      email: 'ana@example.fr',
      language: 'fr',
      termsVersionId: null,
    });
    first.error(new ProgressEvent('error'));
    await fixture.whenStable();
    expect(host.querySelector('[data-refusal]')?.textContent).toContain('Pas de connexion');

    host.querySelector<HTMLButtonElement>('[data-submit]')?.click();
    const second = http.expectOne(REGISTER_URL);
    expect(second.request.body.requestId).toBe(first.request.body.requestId);
    second.flush(null);
    await vi.waitFor(() => expect(host.querySelector('[data-sent]')).not.toBeNull());
    expect(host.querySelector('[data-sent]')?.textContent).toContain('ana@example.fr');
    http
      .expectOne(SALE_URL)
      .flush({ status: 'published', sessions: OPEN, ticketTypes: [FREE], resales: [] });
    await fixture.whenStable();

    // Une seconde réservation repart d'un formulaire neuf.
    type(host, 'fold-number-input input', '1');
    await fixture.whenStable();
    expect(host.querySelector('[data-sent]')).toBeNull();
    expect(host.querySelector<HTMLInputElement>('input[type="email"]')?.value).toBe('');
  });

  it('complet, propose les billets revendus, et les garde par le parcours payant', async () => {
    const { fixture, host, rows } = await selling({
      sessions: [{ id: 's', remaining: 0, open: true }],
      ticketTypes: [{ ...OFFER, remaining: 0 }],
      resales: [{ sessionId: 's', ticketTypeId: 'a', count: 2, priceCents: 1800 }],
    });
    expect(rows[0]?.textContent).toContain('Complet');
    const resales = host.querySelector('[data-resales]');
    expect(resales?.textContent).toMatch(/2 disponibles[\s\S]*à partir de[\s\S]*18,00\s€/u);
    type(host, '[data-resales] input', '1');
    await fixture.whenStable();
    expect(host.querySelector('app-purchase-form')).not.toBeNull();
  });

  it('sans billet revendu, ou à une autre séance : la section n’existe pas', async () => {
    const elsewhere = { sessionId: 'x', ticketTypeId: 'a', count: 2, priceCents: 1800 };
    const { host } = await selling({ sessions: OPEN, ticketTypes: [OFFER], resales: [elsewhere] });
    expect(host.querySelector('[data-resales]')).toBeNull();
  });

  it('ne propose pas plus de places que la séance en a', async () => {
    const { host } = await selling({
      sessions: [{ id: 's', remaining: 2, open: true }],
      ticketTypes: [FREE],
    });
    expect(host.querySelector<HTMLInputElement>('fold-number-input input')?.max).toBe('2');
  });
});
