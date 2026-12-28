import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { B2B_API_BASE } from '../api/api-config';
import { INTENT_KEY_HEADER } from '../shared/gesture-intents';
import { EventSuppliersService } from './event-suppliers.service';

const BASE = `${B2B_API_BASE}/admin/event-suppliers`;

describe('EventSuppliersService', () => {
  it('lit, crée sous sa clé, modifie, archive et rétablit', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const service = TestBed.inject(EventSuppliersService);
    const http = TestBed.inject(HttpTestingController);

    const articles = service.articles();
    http.expectOne(`${B2B_API_BASE}/admin/event-articles`).flush([]);
    expect(await articles).toEqual([]);

    const payload = { name: 'Cuisine', kind: 'external', account: null } as const;
    const created = service.create(payload, 'k-1');
    const post = http.expectOne({ url: BASE, method: 'POST' });
    expect(post.request.headers.get(INTENT_KEY_HEADER)).toBe('k-1');
    expect(post.request.body).toEqual(payload);
    post.flush({ id: 's_1' });
    expect(await created).toEqual({ id: 's_1' });

    const calls = [
      { send: service.revise('s 1', { name: 'C', account: null }), method: 'PUT', url: '/s%201' },
      { send: service.archive('s 1'), method: 'DELETE', url: '/s%201' },
      { send: service.restore('s 1'), method: 'POST', url: '/s%201/restore' },
    ];
    for (const { send, method, url } of calls) {
      http.expectOne({ url: `${BASE}${url}`, method }).flush(null);
      await send;
    }
    http.verify();
  });
});
