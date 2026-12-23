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

  it('un geste part à l’adresse de sa séance', async () => {
    const { api, http } = setup();
    const placed = api.place(SESSION, { bookingRefs: ['A'], tableIds: ['t_1'] });
    const sent = http.expectOne(({ url }) =>
      url.endsWith('/seating/plans/folie_event_session/s_1/placements'),
    );
    expect(sent.request.body).toEqual({ bookingRefs: ['A'], tableIds: ['t_1'] });
    sent.flush(null);
    await placed;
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
