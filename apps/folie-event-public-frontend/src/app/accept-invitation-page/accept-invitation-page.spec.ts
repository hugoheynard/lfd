import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import type { FolieEventPublicInvitationView } from '@lfd/folie-event-contracts';
import { of } from 'rxjs';

import { NO_TERMS_OF_USE } from '../shared/terms/no-terms-of-use.fixture';
import { AcceptInvitationPage } from './accept-invitation-page';

const API = '/api/lfd/folie-event/public/invitations';
const TOKEN = 'l1.sceau';

const INVITATION: FolieEventPublicInvitationView = {
  state: 'open',
  eventTitle: { fr: 'La Soirée' },
  startsAt: '2030-01-05T21:00:00.000Z',
  venueName: 'La Terrasse',
  ticketTypeName: { fr: 'Carré VIP' },
  organizer: 'Arcs',
  minimumAge: 18,
  entryConditions: null,
};

async function open(
  invitation: FolieEventPublicInvitationView | null,
  fragment: string | null = TOKEN,
) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      NO_TERMS_OF_USE,
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { fragment: of(fragment) } },
    ],
  });
  const fixture = TestBed.createComponent(AcceptInvitationPage);
  fixture.detectChanges();
  TestBed.tick();
  const http = TestBed.inject(HttpTestingController);
  if (invitation !== null) {
    const read = http.expectOne(API);
    expect(read.request.headers.get('x-folie-event-invitation-token')).toBe(TOKEN);
    read.flush(invitation);
    await fixture.whenStable();
  }
  const host: HTMLElement = fixture.nativeElement;
  const fill = async (values: readonly string[]) => {
    [...host.querySelectorAll('input')].forEach((input, i) => {
      input.value = values[i] ?? '';
      input.dispatchEvent(new Event('input'));
    });
    await fixture.whenStable();
  };
  return { fixture, host, http, fill };
}

describe('accepter une invitation', () => {
  it('un nom et une adresse suffisent ; le jeton ne passe jamais dans l’adresse', async () => {
    const { fixture, host, http, fill } = await open(INVITATION);
    expect(host.textContent).toContain('Carré VIP');
    expect(host.querySelector('[data-minimum-age]')).not.toBeNull();
    http.expectNone(`${API}/accept`);
    await fill(['Léa Martin', 'lea@example.fr']);
    host.querySelector('form')?.dispatchEvent(new Event('submit'));
    const sent = http.expectOne(`${API}/accept`);
    expect(sent.request.body).toEqual({
      name: 'Léa Martin',
      email: 'lea@example.fr',
      language: 'fr',
      termsVersionId: null,
    });
    expect(sent.request.urlWithParams).not.toContain(TOKEN);
    sent.flush(null);
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(host.querySelector('[data-sent]')?.textContent).toContain('lea@example.fr');
    });
    expect(host.querySelector('form')).toBeNull();
  });

  it('plus de place : ni formulaire, ni raison', async () => {
    const { host } = await open({ ...INVITATION, state: 'over' });
    expect(host.querySelector('[data-over]')).not.toBeNull();
    expect(host.querySelector('form')).toBeNull();
  });

  it('un refus se lit, et la saisie reste', async () => {
    const { fixture, host, http, fill } = await open(INVITATION);
    await fill(['Léa', 'lea@example.fr']);
    host.querySelector('form')?.dispatchEvent(new Event('submit'));
    http
      .expectOne(`${API}/accept`)
      .flush({ message: 'Il n’y a plus d’invitation.' }, { status: 409, statusText: 'Conflict' });
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(host.querySelector('[data-refusal]')?.textContent).toContain('plus d’invitation');
    });
    expect(host.querySelector('input')?.value).toBe('Léa');
  });

  it('sans jeton, explique le lien et ne demande rien', async () => {
    const { host, http } = await open(null, null);
    expect(host.querySelector('[data-no-link]')).not.toBeNull();
    http.expectNone(API);
  });
});
