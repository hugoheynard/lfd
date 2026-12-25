import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { GiftOfferPayload } from '@lfd/backoffice-contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { GiftOffersService } from '../gift-offers.service';

const PAYLOAD: GiftOfferPayload = {
  itemSku: 'CIDRE-02',
  rule: 'per_order',
  orderLimit: 500,
  maxGifts: null,
  audience: 'public',
  operationKey: 'noel-2026',
  startsAt: '2026-12-26T05:30:00.000Z',
  endsAt: null,
};

describe('GiftOffersService', () => {
  let http: HttpTestingController;
  let service: GiftOffersService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(GiftOffersService);
  });
  afterEach(() => {
    http.verify();
  });

  it('crée sous sa clé d’intention', async () => {
    const created = service.create(PAYLOAD, 'cle-1');
    const call = http.expectOne((r) => r.url.endsWith('/admin/gift-offers'));
    expect(call.request.method).toBe('POST');
    expect(call.request.headers.get('Idempotency-Key')).toBe('cle-1');
    expect(call.request.body).toEqual(PAYLOAD);
    call.flush({ id: 'offer-1' });
    await expect(created).resolves.toEqual({ id: 'offer-1' });
  });

  it('modifie, suspend, reprend et archive en PUT', async () => {
    const calls = [
      { sent: service.edit('a/b', PAYLOAD), tail: '/admin/gift-offers/a%2Fb' },
      { sent: service.pause('x'), tail: '/admin/gift-offers/x/pause' },
      { sent: service.resume('x'), tail: '/admin/gift-offers/x/resume' },
      { sent: service.archive('x'), tail: '/admin/gift-offers/x/archive' },
    ];
    for (const { sent, tail } of calls) {
      const call = http.expectOne((r) => r.url.endsWith(tail));
      expect(call.request.method).toBe('PUT');
      call.flush(null);
      await sent;
    }
  });
});
