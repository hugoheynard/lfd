import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { StockValueService } from './stock-value.service';

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  return { api: TestBed.inject(StockValueService), http: TestBed.inject(HttpTestingController) };
}

describe('StockValueService', () => {
  it('demande une période et une page', async () => {
    const { api, http } = setup();
    const answer = api.period({ from: '2025-03-01', to: '2025-03-31' }, { offset: 50, limit: 50 });
    const call = http.expectOne((request) => request.url.endsWith('/stock-value/period'));
    expect(call.request.params.toString()).toBe('from=2025-03-01&to=2025-03-31&offset=50&limit=50');
    call.flush({ count: 0 });
    await answer;
  });

  it('nomme le fichier du mois, même quand l’en-tête ne se lit pas', async () => {
    const { api, http } = setup();
    const answer = api.monthExport('2025-03');
    http
      .expectOne((request) => request.url.endsWith('/stock-value/month-export'))
      .flush(new Blob(['a;b']));
    expect((await answer).fileName).toBe('folie-shop-stock-2025-03.csv');
  });
});
