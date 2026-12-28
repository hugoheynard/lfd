import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { DoorApi } from './door-api';
import { DoorClock } from './door-clock';

const CHANGES = '/api/lfd/folie-event/door/changes?since=4';
const HOUR_MS = 60 * 60_000;
let http: HttpTestingController;
let api: DoorApi;

beforeEach(() => {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  http = TestBed.inject(HttpTestingController);
  api = TestBed.inject(DoorApi);
});

describe('DoorApi', () => {
  it('porte le jeton dans l’en-tête, jamais dans l’adresse, et apprend l’heure du serveur', async () => {
    const reading = api.changes('door-a.secret', '4');
    const { request, flush } = bound(http.expectOne(CHANGES));
    expect(request.headers.get('x-folie-event-door-token')).toBe('door-a.secret');
    expect(request.urlWithParams).not.toContain('secret');
    const body = { ticketTypes: [], tickets: [], passages: [], cursor: '4', complete: true };
    flush(body, { headers: { Date: new Date(Date.now() + HOUR_MS).toUTCString() } });
    expect(await reading).toEqual(body);
    expect(Math.abs(TestBed.inject(DoorClock).offset() - HOUR_MS)).toBeLessThan(2_000);
  });

  it.each([
    [403, { code: 'folie_event.door.access_refused' }, 'refused'],
    [403, { code: 'folie_event.door.scan_over' }, 'over'],
    // Le portail d'un wifi public, ou un pare-feu : l'accès n'est pas coupé pour autant.
    [403, '<html>Connectez-vous</html>', 'unreachable'],
    [400, { code: 'validation' }, 'invalid'],
    [404, { code: 'folie_event.door.opening_not_found' }, 'not_found'],
    [500, {}, 'unreachable'],
    [503, {}, 'unreachable'],
  ])('un %i avec %o : %s', async (status, body, kind) => {
    const reading = api.changes('t', '4');
    http.expectOne(CHANGES).flush(body, { status, statusText: 'x' });
    await expect(reading).rejects.toMatchObject({ kind });
  });

  it('une réponse 200 qui n’est pas la nôtre vaut une absence de réseau, et n’apprend pas l’heure', async () => {
    const reading = api.changes('t', '4');
    const headers = { Date: new Date(Date.now() + HOUR_MS).toUTCString() };
    http.expectOne(CHANGES).flush({ bienvenue: 'wifi' }, { headers });
    await expect(reading).rejects.toMatchObject({ kind: 'unreachable' });
    expect(TestBed.inject(DoorClock).offset()).toBe(0);
  });

  it('attend ce que le serveur demande', async () => {
    const reading = api.changes('t', '4');
    http
      .expectOne(CHANGES)
      .flush({}, { status: 429, statusText: 'x', headers: { 'Retry-After': '30' } });
    await expect(reading).rejects.toMatchObject({ kind: 'throttled', retryAfterMs: 30_000 });
  });
});

function bound(sent: ReturnType<HttpTestingController['expectOne']>) {
  return { request: sent.request, flush: sent.flush.bind(sent) };
}
