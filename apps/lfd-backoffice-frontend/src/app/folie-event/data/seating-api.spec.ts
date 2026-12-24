import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { INTENT_KEY_HEADER } from '../../shared/gesture-intents';
import { layout } from '../__tests__/seating-fixtures';
import { SeatingApi, sessionSubject, venuePlace } from './seating-api';

function setup() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  return { api: TestBed.inject(SeatingApi), http: TestBed.inject(HttpTestingController) };
}

const SESSION = sessionSubject('s_1');

describe('SeatingApi', () => {
  it('lit les salles d’un lieu', async () => {
    const { api, http } = setup();
    const rooms = api.rooms(venuePlace('v_1'));
    const sent = http.expectOne(({ url }) => url.endsWith('/seating/rooms'));
    expect(sent.request.params.get('placeType')).toBe('folie_event_venue');
    expect(sent.request.params.get('placeId')).toBe('v_1');
    sent.flush([]);
    expect(await rooms).toEqual([]);
  });

  it('une mise en place se crée dans son espace, sous sa clé d’intention', async () => {
    const { api, http } = setup();
    const payload = { name: 'Cabaret', tables: [layout(1)] };
    const drawn = api.drawSetup('room_1', payload);
    const sent = http.expectOne(({ url }) => url.endsWith('/seating/rooms/room_1/setups'));
    expect(sent.request.method).toBe('POST');
    expect(sent.request.body).toEqual(payload);
    expect(sent.request.headers.get(INTENT_KEY_HEADER)).not.toBeNull();
    sent.flush({ id: 'setup_2' });
    expect(await drawn).toEqual({ id: 'setup_2' });
  });

  it('corriger et archiver une mise en place portent la version vue', async () => {
    const { api, http } = setup();
    const corrected = api.correctSetup('setup_1', { name: 'Cabaret', tables: [], version: 5 });
    const put = http.expectOne(({ url }) => url.endsWith('/seating/setups/setup_1'));
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({ name: 'Cabaret', tables: [], version: 5 });
    put.flush(null);
    await corrected;
    const archived = api.moveSetup('setup_1', 'archive', 6);
    const post = http.expectOne(({ url }) => url.endsWith('/seating/setups/setup_1/archive'));
    expect(post.request.body).toEqual({ version: 6 });
    post.flush(null);
    await archived;
  });

  it('changer la mise en place d’un espace du plan part à son numéro', async () => {
    const { api, http } = setup();
    const done = api.layOutSpace(SESSION, 2, { setupId: null });
    const sent = http.expectOne(({ url }) =>
      url.endsWith('/seating/plans/folie_event_session/s_1/spaces/2/setup'),
    );
    expect(sent.request.method).toBe('PUT');
    expect(sent.request.body).toEqual({ setupId: null });
    sent.flush(null);
    await done;
  });

  it('un geste part à l’adresse de sa séance', async () => {
    const { api, http } = setup();
    const placed = api.place(SESSION, {
      bookingRefs: ['A'],
      tableIds: ['t_1'],
      sectionNumber: null,
    });
    const sent = http.expectOne(({ url }) =>
      url.endsWith('/seating/plans/folie_event_session/s_1/placements'),
    );
    expect(sent.request.body).toEqual({
      bookingRefs: ['A'],
      tableIds: ['t_1'],
      sectionNumber: null,
    });
    sent.flush(null);
    await placed;
  });

  it('une allergie part dans le corps, jamais dans l’adresse', async () => {
    const { api, http } = setup();
    const payload = {
      answer: 'declared',
      choices: [{ kind: 'entry', key: 'hazelnut' }],
      note: 'traces',
      consentGiven: true,
      consentVersion: 'v1',
    } as const;
    const recorded = api.recordAllergies(SESSION, 'g_1', payload);
    const sent = http.expectOne(({ method }) => method === 'PUT');
    expect(sent.request.urlWithParams).toMatch(
      /\/seating\/plans\/folie_event_session\/s_1\/guests\/g_1\/allergies$/,
    );
    expect(sent.request.body).toEqual(payload);
    sent.flush(null);
    await recorded;
  });

  it('une célébration s’efface à l’adresse de sa réservation', async () => {
    const { api, http } = setup();
    const erased = api.eraseCelebration(SESSION, 'b_1');
    const sent = http.expectOne(({ url }) => url.endsWith('/s_1/bookings/b_1/celebration'));
    expect(sent.request.method).toBe('DELETE');
    sent.flush(null);
    await erased;
  });

  it('trancher une demande part à son adresse', async () => {
    const { api, http } = setup();
    const decided = api.decideRequest(SESSION, 'r_1', { accepted: false });
    const sent = http.expectOne(({ url }) =>
      url.endsWith('/seating/plans/folie_event_session/s_1/requests/r_1'),
    );
    expect(sent.request.method).toBe('PUT');
    expect(sent.request.body).toEqual({ accepted: false });
    sent.flush(null);
    await decided;
  });

  it('reprendre un plan part sous sa clé d’intention', async () => {
    const { api, http } = setup();
    const carried = api.carryPlan(SESSION, { source: sessionSubject('s_0') });
    const sent = http.expectOne(({ url }) => url.endsWith('/s_1/carry'));
    expect(sent.request.method).toBe('POST');
    expect(sent.request.body).toEqual({ source: { type: 'folie_event_session', id: 's_0' } });
    expect(sent.request.headers.get(INTENT_KEY_HEADER)).not.toBeNull();
    sent.flush(null, { status: 204, statusText: 'No Content' });
    await carried;
  });

  it('réessayer la même création garde sa clé ; la corriger, ou recommencer, en prend une autre', async () => {
    const { api, http } = setup();
    const keys: (string | null)[] = [];
    const add = async (number: number, status: number): Promise<void> => {
      const done = api.addTable(SESSION, layout(number)).catch(() => undefined);
      const sent = http.expectOne(({ url }) => url.endsWith('/tables'));
      keys.push(sent.request.headers.get(INTENT_KEY_HEADER));
      sent.flush(status === 201 ? { id: 't' } : null, { status, statusText: 'x' });
      await done;
    };
    await add(1, 500);
    await add(1, 201);
    await add(1, 201);
    await add(2, 201);
    expect(keys[0]).not.toBeNull();
    expect(keys[1]).toBe(keys[0]);
    expect(new Set(keys).size).toBe(3);
  });
});
