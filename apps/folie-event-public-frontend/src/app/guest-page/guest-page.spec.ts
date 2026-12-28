import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import type { FolieEventGuestPageView } from '@lfd/folie-event-contracts';
import { of } from 'rxjs';

import { screenOf } from '../shared/table/table-testing';
import { GuestPage } from './guest-page';

const API = '/api/lfd/folie-event/public/guest';
const TOKEN = 'jeton-du-convive';
const DAY_MS = 86_400_000;
const inDays = (days: number): string => new Date(Date.now() + days * DAY_MS).toISOString();

const page = (over: Partial<FolieEventGuestPageView> = {}): FolieEventGuestPageView => ({
  eventTitle: { fr: 'La Soirée' },
  startsAt: inDays(5),
  venueName: 'La Terrasse',
  name: 'Léo',
  open: true,
  closesAt: inDays(3),
  answeredAt: null,
  allergyOptions: null,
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
  const screen = screenOf(TestBed.createComponent(GuestPage));
  TestBed.tick();
  return screen;
}

describe('la page d’un convive', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('se lit par l’en-tête du convive : le jeton n’est dans aucune adresse', () => {
    const { request } = open(TOKEN).http.expectOne(API);
    expect(request.headers.get('x-folie-event-guest-token')).toBe(TOKEN);
    expect(request.headers.has('x-folie-event-access-token')).toBe(false);
    expect(request.urlWithParams).not.toContain(TOKEN);
  });

  it('🔴 une surprise ne s’affiche pas, même si l’API l’envoyait par erreur', async () => {
    const { host, http, settled } = open(TOKEN);
    http.expectOne(API).flush({
      ...page(),
      celebration: { kind: 'birthday', note: '40 ans, bougies', ticketId: 't1', surprise: true },
      partySize: 6,
      code: 'ABCD2345',
      qr: 'jeton-signe',
    });
    await settled();
    expect(host.textContent).toContain('La Terrasse');
    expect(host.innerHTML).not.toMatch(
      /40 ans|bougies|birthday|anniversaire|surprise|fête|tablée|ABCD|jeton-signe/iu,
    );
    expect(host.querySelector('app-qr-code')).toBeNull();
  });

  it('sans repas ni réponse, ne parle d’aucune allergie', async () => {
    const { host, http, settled } = open(TOKEN);
    http.expectOne(API).flush(page());
    await settled();
    expect(host.textContent).not.toMatch(/allergie/iu);
  });

  it('corrige son nom, puis relit la page', async () => {
    const { host, http, settled, type, click } = open(TOKEN);
    http.expectOne(API).flush(page());
    await settled();
    await type('input', 'Léo Martin');
    await click('[data-save-name]');
    const sent = http.expectOne(`${API}/name`);
    expect(sent.request.body).toEqual({ name: 'Léo Martin' });
    sent.flush(null);
    await vi.waitFor(() => {
      TestBed.tick();
      http.expectOne(API).flush(page({ name: 'Léo Martin' }));
    });
    await settled();
    expect(host.querySelector('[data-name-saved]')).not.toBeNull();
  });

  it('un lien mort dit à qui en demander un nouveau', async () => {
    const { host, http, settled } = open(TOKEN);
    http.expectOne(API).flush(null, { status: 404, statusText: 'x' });
    await settled();
    expect(host.querySelector('[data-dead]')?.textContent.trim()).toBe(
      'Ce lien ne s’ouvre plus : demandez-en un nouveau à la personne qui a acheté les billets.',
    );
  });

  it('la date limite passée, le nom se lit seulement', async () => {
    const { host, http, settled } = open(TOKEN);
    http.expectOne(API).flush(page({ open: false }));
    await settled();
    expect(host.querySelector('[data-closed]')).not.toBeNull();
    expect(host.querySelector('input')).toBeNull();
    expect(host.textContent).toContain('Léo');
  });

  it('🔴 au serveur, ne lit rien et ne rend rien de personnel, même le jeton sous la main', async () => {
    // Le drapeau que lit `afterNextRender` : rien ne s'exécute après le rendu.
    vi.stubGlobal('ngServerMode', true);
    const { host, http, settled } = open(TOKEN);
    await settled();
    http.expectNone(API);
    expect(host.innerHTML).not.toContain(TOKEN);
    expect(host.querySelector('fold-loading')).not.toBeNull();
  });
});
