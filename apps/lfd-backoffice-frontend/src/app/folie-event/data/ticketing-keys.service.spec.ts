import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { INTENT_KEY_HEADER } from '../../shared/gesture-intents';
import { TicketingKeysService } from './ticketing-keys.service';

let service: TicketingKeysService;
let http: HttpTestingController;

beforeEach(() => {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  service = TestBed.inject(TicketingKeysService);
  http = TestBed.inject(HttpTestingController);
});

/** Un envoi vers cette route, sa clé d'intention, et sa réponse. */
function sent(path: string, status: 204 | 503): string | null {
  const call = http.expectOne((request) => request.url.endsWith(`/folie-event/admin/${path}`));
  expect(call.request.method).toBe('POST');
  const key = call.request.headers.get(INTENT_KEY_HEADER);
  if (status === 204) {
    call.flush(null, { status, statusText: 'No Content' });
  } else {
    call.flush({ message: 'Recommencez.' }, { status, statusText: 'Service Unavailable' });
  }
  return key;
}

describe('TicketingKeysService', () => {
  it('garde la clé d’intention jusqu’au succès, puis en prend une neuve', async () => {
    const path = 'ticketing-keys/ticket_qr/rotate';
    const failed = service.rotate('ticket_qr');
    const first = sent(path, 503);
    await expect(failed).rejects.toMatchObject({ status: 503 });
    const retried = service.rotate('ticket_qr');
    expect(sent(path, 204)).toBe(first);
    await retried;
    const next = service.rotate('ticket_qr');
    expect(sent(path, 204)).not.toBe(first);
    await next;
    expect(first).not.toBeNull();
  });

  it('chaque clé retirée a son intention à elle', async () => {
    const one = service.withdraw('k1');
    const two = service.withdraw('k2');
    const [first, second] = [
      sent('ticketing-keys/k1/withdraw', 204),
      sent('ticketing-keys/k2/withdraw', 204),
    ];
    await Promise.all([one, two]);
    expect(first).not.toBe(second);
  });
});
