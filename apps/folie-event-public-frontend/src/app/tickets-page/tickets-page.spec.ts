import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import type {
  FolieEventPublicTicketsView,
  FolieEventPublicTicketView,
  FolieEventResaleTerms,
} from '@lfd/folie-event-contracts';
import { of } from 'rxjs';

import { NO_TERMS_OF_USE } from '../shared/terms/no-terms-of-use.fixture';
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
  transfer: null,
  resale: null,
  ...over,
});

function open(fragment: string | null) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      NO_TERMS_OF_USE,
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

/** Une soirée sans plan de table : la section ne montre rien. */
async function withoutTable(http: HttpTestingController): Promise<void> {
  await vi.waitFor(() => {
    TestBed.tick();
    http.expectOne(`${API}/table`).flush(null, { status: 404, statusText: 'Not Found' });
  });
}

async function holding(...tickets: FolieEventPublicTicketView[]) {
  const page = open(TOKEN);
  const view: FolieEventPublicTicketsView = {
    holderName: 'Ana Lopez',
    minimumAge: 18,
    entryConditions: { fr: 'Tenue correcte exigée.' },
    partners: [],
    posterColor: '#ffc72e',
    language: 'fr',
    received: false,
    tickets,
  };
  page.http.expectOne(API).flush(view);
  await withoutTable(page.http);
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
    expect(request.headers.get('x-folie-event-access-token')).toBe(TOKEN);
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

  it('un billet qui n’entre plus perd sa couleur d’affiche', async () => {
    const { host } = await holding(ticket(), ticket({ id: 't2', state: 'cancelled', qr: null }));
    const covers = [...host.querySelectorAll<HTMLElement>('fold-ticket')].map((one) =>
      one.style.getPropertyValue('--_cover'),
    );
    expect(covers).toEqual(['#ffc72e', '#c9d8e9']);
  });

  it('rend un billet gratuit après confirmation, puis relit la liste', async () => {
    const { http, click, confirm } = await holding(ticket());
    await click('[data-give-back]');
    http.expectNone(`${API}/t1/cancel`);
    await confirm('Rendre le billet');
    const sent = http.expectOne(`${API}/t1/cancel`);
    expect(sent.request.headers.get('x-folie-event-access-token')).toBe(TOKEN);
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

  it('propose un billet à quelqu’un, puis relit la liste', async () => {
    const { fixture, host, http, click } = await holding(
      ticket({ transfer: { state: 'allowed' } }),
    );
    await click('[data-give]');
    const fields = [...host.querySelectorAll<HTMLInputElement>('app-give-ticket input')];
    ['Paul Roy', 'paul@example.fr'].forEach((value, index) => {
      const field = fields[index];
      if (field === undefined) throw new Error('champ absent');
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await fixture.whenStable();
    await click('app-give-ticket button[type="submit"]');
    const sent = http.expectOne({ method: 'POST', url: `${API}/t1/transfer` });
    expect(sent.request.body).toEqual({ name: 'Paul Roy', email: 'paul@example.fr' });
    expect(sent.request.headers.get('x-folie-event-access-token')).toBe(TOKEN);
    sent.flush(null);
    await vi.waitFor(() => {
      TestBed.tick();
      http.expectOne(API);
    });
  });

  it('un billet proposé garde son QR et peut se reprendre', async () => {
    const { host, http, click } = await holding(
      ticket({ transfer: { state: 'offered', recipientName: 'Paul Roy' } }),
    );
    expect(host.querySelector('app-qr-code')).not.toBeNull();
    expect(host.querySelector('[data-offered]')?.textContent).toContain('Paul Roy');
    await click('[data-take-back]');
    http.expectOne({ method: 'DELETE', url: `${API}/t1/transfer` });
  });

  const forSale = (over: Partial<FolieEventResaleTerms> = {}) => ({
    mention: 'paid' as const,
    priceCents: 1500,
    resale: {
      state: 'allowed' as const,
      terms: {
        price: 'seller' as const,
        paidCents: 1500,
        feeCents: 100,
        receivesCents: null,
        opens: 'sold_out' as const,
        closesAt: new Date(Date.now() + DAY_MS / 2).toISOString(),
        ...over,
      },
    },
  });

  it('met en vente à mon prix, après m’avoir dit ce que je recevrai', async () => {
    const { fixture, host, http, click } = await holding(ticket(forSale()));
    await click('[data-sell]');
    const submit = host.querySelector<HTMLButtonElement>('app-sell-ticket button[type="submit"]');
    const type = async (value: string) => {
      const field = host.querySelector<HTMLInputElement>('app-sell-ticket input');
      if (field === null) throw new Error('champ absent');
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      await fixture.whenStable();
    };
    for (const refused of ['', '15,01', '1', 'dix']) {
      await type(refused);
      expect(submit?.disabled).toBe(true);
    }
    await type('12,50');
    expect(host.querySelector('[data-receives]')?.textContent).toContain('11,50');
    await click('app-sell-ticket button[type="submit"]');
    const sent = http.expectOne({ method: 'POST', url: `${API}/t1/resale` });
    expect(sent.request.body).toEqual({ askedCents: 1250, termsVersionId: null });
    expect(sent.request.headers.get('x-folie-event-access-token')).toBe(TOKEN);
    sent.flush(null);
    await vi.waitFor(() => {
      TestBed.tick();
      http.expectOne(API);
    });
  });

  it('au prix de l’organisateur, n’en demande aucun', async () => {
    const { host, http, click } = await holding(
      ticket(forSale({ price: 'paid', receivesCents: 1400 })),
    );
    await click('[data-sell]');
    expect(host.querySelector('app-sell-ticket input')).toBeNull();
    expect(host.querySelector('[data-receives]')?.textContent).toContain('14,00');
    await click('app-sell-ticket button[type="submit"]');
    expect(http.expectOne({ url: `${API}/t1/resale` }).request.body).toEqual({
      askedCents: null,
      termsVersionId: null,
    });
  });

  it('en vente, garde son QR, ne propose plus le remboursement, et se retire', async () => {
    const { terms } = forSale({ receivesCents: 900 }).resale;
    const { host, http, click } = await holding(
      ticket({ ...forSale(), resale: { state: 'listed', askedCents: 1000, terms } }),
    );
    expect(host.querySelector('app-qr-code')).not.toBeNull();
    expect(host.querySelector('[data-listed]')).not.toBeNull();
    expect(host.querySelector('[data-refund]')).toBeNull();
    expect(host.querySelector('[data-give-back]')).toBeNull();
    await click('[data-withdraw]');
    http.expectOne({ method: 'DELETE', url: `${API}/t1/resale` });
  });

  it('vendu, dit ce que la carte reçoit, et n’a plus de geste', async () => {
    const { host } = await holding(
      ticket({
        ...forSale(),
        state: 'cancelled',
        qr: null,
        resale: { state: 'sold', refundCents: 1400 },
      }),
    );
    expect(host.querySelector('[data-sold]')?.textContent).toContain('14,00');
    expect(host.querySelector('app-sell-ticket')).toBeNull();
    expect(host.querySelector('[data-refund]')).toBeNull();
  });

  it('un billet donné ne propose l’argent qu’après un report', async () => {
    const gone = { state: 'cancelled', qr: null, mention: 'paid', priceCents: 1500 } as const;
    const { host } = await holding(
      ticket({
        ...gone,
        transfer: { state: 'given', recipientName: 'Paul Roy', refundUntil: null },
      }),
      ticket({
        ...gone,
        id: 't2',
        transfer: { state: 'given', recipientName: 'Léa', refundUntil: '2030-01-04' },
      }),
    );
    const [plain, rescheduled] = [...host.querySelectorAll('app-ticket-card')];
    expect(plain?.querySelector('[data-given]')?.textContent).toContain('Paul Roy');
    expect(plain?.querySelector('[data-refund-given]')).toBeNull();
    expect(rescheduled?.textContent).toContain('vendredi 4 janvier 2030');
    expect(rescheduled?.querySelector('[data-refund-given]')).not.toBeNull();
  });

  it('un billet payé reçu de quelqu’un : ni remboursement, ni facture', async () => {
    const { fixture, host, http } = open(TOKEN);
    http.expectOne(API).flush({
      holderName: 'Paul Roy',
      minimumAge: 18,
      entryConditions: { fr: 'Tenue correcte exigée.' },
      partners: [],
      posterColor: null,
      language: 'fr',
      received: true,
      tickets: [ticket({ mention: 'paid', priceCents: 1500, transfer: { state: 'allowed' } })],
    } satisfies FolieEventPublicTicketsView);
    await withoutTable(http);
    await fixture.whenStable();
    expect(host.querySelector('[data-received]')).not.toBeNull();
    expect(host.querySelector('[data-refund]')).toBeNull();
    expect(host.querySelector('[data-invoice]')).toBeNull();
    expect(host.querySelector('[data-give]')).not.toBeNull();
  });
});
