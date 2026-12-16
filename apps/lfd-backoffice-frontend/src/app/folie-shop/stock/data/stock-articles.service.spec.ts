import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { StockArticlesService } from './stock-articles.service';

describe('StockArticlesService', () => {
  it('coupe en lots de 200, et rend tout dans l’ordre', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const http = TestBed.inject(HttpTestingController);
    const codes = Array.from({ length: 201 }, (_, index) => String(index));
    const answer = TestBed.inject(StockArticlesService).byCode(codes);
    const calls = http.match((request) => request.url.endsWith('/stock/articles/by-code'));
    expect(calls.map(({ request }) => request.params.getAll('code')?.length)).toEqual([200, 1]);
    for (const call of calls) {
      const asked = call.request.params.getAll('code') ?? [];
      call.flush(asked.map((code) => ({ code, known: false, sku: null, article: null })));
    }
    expect((await answer).map(({ code }) => code)).toEqual(codes);
  });

  it('demande les étiquettes par SKU', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const http = TestBed.inject(HttpTestingController);
    const answer = TestBed.inject(StockArticlesService).labels(['FS-A', 'FS-B']);
    const call = http.expectOne((request) => request.url.endsWith('/stock/articles/labels'));
    expect(call.request.params.getAll('sku')).toEqual(['FS-A', 'FS-B']);
    call.flush([]);
    expect(await answer).toEqual([]);
  });
});
