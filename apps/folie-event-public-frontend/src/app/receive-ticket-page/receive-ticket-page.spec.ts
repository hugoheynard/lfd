import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import type { FolieEventTransferOfferView } from '@lfd/folie-event-contracts';
import { of } from 'rxjs';

import { NO_TERMS_OF_USE } from '../shared/terms/no-terms-of-use.fixture';
import { ReceiveTicketPage } from './receive-ticket-page';

const API = '/api/lfd/folie-event/public/transfers';
const TOKEN = 't-tr1.empreinte';

const OFFER: FolieEventTransferOfferView = {
  state: 'offered',
  giverName: 'Ana Lopez',
  eventTitle: { fr: 'La Soirée' },
  startsAt: '2030-01-05T21:00:00.000Z',
  venueName: 'La Terrasse',
  ticketTypeName: { fr: 'Entrée' },
  paid: true,
  organizer: 'Arcs',
};

async function open(offer: FolieEventTransferOfferView | null, fragment: string | null = TOKEN) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      NO_TERMS_OF_USE,
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { fragment: of(fragment) } },
    ],
  });
  const fixture = TestBed.createComponent(ReceiveTicketPage);
  fixture.detectChanges();
  TestBed.tick();
  const http = TestBed.inject(HttpTestingController);
  if (offer !== null) {
    http.expectOne(`${API}/offer`).flush(offer);
    await fixture.whenStable();
  }
  const host: HTMLElement = fixture.nativeElement;
  return { fixture, host, http };
}

describe('recevoir un billet', () => {
  it('ouvrir le lien n’accepte rien ; accepter mène à « mes billets » avec le même jeton', async () => {
    const { host, http } = await open(OFFER);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    expect(host.textContent).toContain('Ana Lopez vous donne ce billet');
    expect(host.querySelector('[data-paid]')).not.toBeNull();
    http.expectNone(`${API}/accept`);

    host.querySelector<HTMLButtonElement>('[data-accept]')?.click();
    const sent = http.expectOne(`${API}/accept`);
    expect(sent.request.headers.get('x-folie-event-access-token')).toBe(TOKEN);
    expect(sent.request.urlWithParams).not.toContain(TOKEN);
    sent.flush(null);
    await vi.waitFor(() =>
      expect(navigate).toHaveBeenCalledExactlyOnceWith(['/billets'], { fragment: TOKEN }),
    );
  });

  it('repris entre-temps : la phrase de l’API, sans quitter la page', async () => {
    const { fixture, host, http } = await open(OFFER);
    host.querySelector<HTMLButtonElement>('[data-accept]')?.click();
    http
      .expectOne(`${API}/accept`)
      .flush(
        { message: 'Ce billet n’est plus à prendre.' },
        { status: 409, statusText: 'Conflict' },
      );
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(host.querySelector('[data-refusal]')?.textContent).toContain('plus à prendre');
    });
  });

  it('déjà accepté : ouvre le billet ; repris : plus de bouton', async () => {
    const accepted = await open({ ...OFFER, state: 'accepted' });
    expect(accepted.host.querySelector('[data-open]')).not.toBeNull();
    TestBed.resetTestingModule();
    const closed = await open({ ...OFFER, state: 'closed' });
    expect(closed.host.querySelector('[data-closed]')).not.toBeNull();
    expect(closed.host.querySelector('[data-accept]')).toBeNull();
  });

  it('sans jeton, explique le lien et ne demande rien', async () => {
    const { host, http } = await open(null, null);
    expect(host.querySelector('[data-no-link]')).not.toBeNull();
    http.expectNone(`${API}/offer`);
  });
});
