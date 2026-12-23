import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import type {
  FolieEventPublicTicketsView,
  FolieEventPublicTicketView,
} from '@lfd/folie-event-contracts';
import { of } from 'rxjs';

import { TicketsPage } from './tickets-page';

const API = '/api/lfd/folie-event/public/tickets';
const TOKEN = 'reg_1.empreinte';
const DAY_MS = 86_400_000;

const ticket = (over: Partial<FolieEventPublicTicketView> = {}): FolieEventPublicTicketView => ({
  id: 't1',
  code: 'ABCD-1234',
  state: 'valid',
  eventTitle: { fr: 'La Soirée' },
  startsAt: new Date(Date.now() + DAY_MS).toISOString(),
  venueName: 'La Terrasse',
  ticketTypeName: { fr: 'Entrée' },
  priceCents: 0,
  mention: 'free',
  organizer: 'Arcs',
  qr: 'jeton-signe',
  cancelledAt: null,
  enteredAt: null,
  ...over,
});

function open(fragment: string | null) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { fragment: of(fragment) } },
    ],
  });
  const fixture = TestBed.createComponent(TicketsPage);
  fixture.detectChanges();
  TestBed.tick();
  const host: HTMLElement = fixture.nativeElement;
  return { fixture, host, http: TestBed.inject(HttpTestingController) };
}

async function holding(...tickets: FolieEventPublicTicketView[]) {
  const page = open(TOKEN);
  const view: FolieEventPublicTicketsView = { holderName: 'Ana Lopez', language: 'fr', tickets };
  page.http.expectOne(API).flush(view);
  // Une soirée sans plan de table : la section ne montre rien.
  await vi.waitFor(() => {
    TestBed.tick();
    page.http.expectOne(`${API}/table`).flush(null, { status: 404, statusText: 'Not Found' });
  });
  await page.fixture.whenStable();
  const click = async (selector: string) => {
    page.host.querySelector<HTMLButtonElement>(selector)?.click();
    await page.fixture.whenStable();
  };
  const confirm = async (label: string) => {
    const button = [...page.host.querySelectorAll('button')].find((candidate) =>
      candidate.textContent.includes(label),
    );
    button?.click();
    TestBed.tick();
  };
  return { ...page, click, confirm };
}

describe('mes billets', () => {
  it("lit les billets par l'en-tête : le jeton n'est dans aucune adresse", () => {
    const { http } = open(TOKEN);
    const { request } = http.expectOne(API);
    expect(request.headers.get('x-folie-event-access')).toBe(TOKEN);
    expect(request.urlWithParams).not.toContain(TOKEN);
  });

  it('sans jeton, explique le lien et ne demande rien', () => {
    const { host, http } = open(null);
    expect(host.querySelector('[data-no-link]')).not.toBeNull();
    http.expectNone(API);
  });

  it("dit la phrase de l'API quand le lien n'ouvre rien", async () => {
    const { fixture, host, http } = open(TOKEN);
    http
      .expectOne(API)
      .flush({ message: 'Ce billet est introuvable.' }, { status: 404, statusText: 'Not Found' });
    await fixture.whenStable();
    expect(host.querySelector('[data-refusal]')?.textContent).toContain('introuvable');
  });

  it('montre le QR d’un billet valide, pas celui d’un billet annulé', async () => {
    const { host } = await holding(ticket(), ticket({ id: 't2', state: 'cancelled', qr: null }));
    const [valid, cancelled] = [...host.querySelectorAll('app-ticket-card')];
    expect(valid?.querySelector('app-qr-code path')?.getAttribute('d')).toMatch(/^M4 4h1v1h-1z/u);
    expect(cancelled?.querySelector('app-qr-code')).toBeNull();
    expect(cancelled?.textContent).toContain('Annulé');
    expect(cancelled?.querySelector('[data-give-back]')).toBeNull();
  });

  it('rend un billet gratuit après confirmation, puis relit la liste', async () => {
    const { http, click, confirm } = await holding(ticket());
    await click('[data-give-back]');
    http.expectNone(`${API}/t1/cancel`);
    await confirm('Rendre le billet');
    const sent = http.expectOne(`${API}/t1/cancel`);
    expect(sent.request.headers.get('x-folie-event-access')).toBe(TOKEN);
    sent.flush(null);
    await vi.waitFor(() => {
      TestBed.tick();
      http.expectOne(API);
    });
  });

  it('un billet payé se rembourse sur demande, et reste valable', async () => {
    const { fixture, host, http, click, confirm } = await holding(
      ticket({ mention: 'paid', priceCents: 1500 }),
    );
    expect(host.querySelector('[data-give-back]')).toBeNull();
    expect(host.querySelector('[data-invoice]')).not.toBeNull();
    await click('[data-refund]');
    await confirm('Demander');
    http.expectOne(`${API}/t1/refund-wish`).flush(null);
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(host.querySelector('[data-refund-asked]')).not.toBeNull();
    });
    expect(host.querySelector('app-qr-code')).not.toBeNull();
  });

  it('après le début de la soirée, ne propose plus de rendre le billet', async () => {
    const { host } = await holding(
      ticket({ startsAt: new Date(Date.now() - DAY_MS).toISOString() }),
    );
    expect(host.querySelector('[data-give-back]')).toBeNull();
    expect(host.querySelector('app-qr-code')).not.toBeNull();
  });
});
