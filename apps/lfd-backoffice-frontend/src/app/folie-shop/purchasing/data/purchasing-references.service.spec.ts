import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { directoryProduct } from '../__tests__/directory-fixture';
import { PurchasingReferencesService } from './purchasing-references.service';

const PAGE = 200;

function rows(count: number, from = 0) {
  return Array.from({ length: count }, (_, index) =>
    directoryProduct(`prd_${String(from + index)}`),
  );
}

describe('PurchasingReferencesService', () => {
  it('lit toutes les pages des produits, dans l’ordre', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const http = TestBed.inject(HttpTestingController);
    const reading = TestBed.inject(PurchasingReferencesService).products(true);
    http
      .expectOne(({ params }) => params.get('offset') === '0')
      .flush({ total: 201, rows: rows(PAGE) });
    await new Promise((resolve) => setTimeout(resolve));
    const second = http.expectOne(({ params }) => params.get('offset') === '200');
    expect(second.request.params.get('withArchived')).toBe('true');
    expect(second.request.url).toContain('/purchasing/products');
    second.flush({ total: 201, rows: rows(1, PAGE) });
    const products = await reading;
    expect(products).toHaveLength(201);
    expect(products.at(-1)?.id).toBe('prd_200');
    http.verify();
  });
});
