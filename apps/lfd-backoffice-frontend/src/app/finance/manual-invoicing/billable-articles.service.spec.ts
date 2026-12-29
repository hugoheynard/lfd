import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { billableBuyerOf, BillableArticlesService } from './billable-articles.service';
import { blankNewBuyer } from './manual-invoice-issue';

describe('BillableArticlesService', () => {
  function setup() {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    return {
      service: TestBed.inject(BillableArticlesService),
      http: TestBed.inject(HttpTestingController),
    };
  }

  it("demande les prix d'un client sur la route qui montre son tarif", async () => {
    const { service, http } = setup();
    const lines = [{ reference: 'VIE-001-1', quantityThousandths: 1000 }];
    const answer = service.prices({ kind: 'company', companyId: 'c1' }, lines);
    const request = http.expectOne(({ url }) => url.endsWith('/articles/company/prices'));
    expect(request.request.body).toEqual({ companyId: 'c1', lines });
    request.flush({ prices: [] });
    await expect(answer).resolves.toEqual({ prices: [] });
  });

  it('cherche pour un ponctuel sans passer par la route des clients', async () => {
    const { service, http } = setup();
    const answer = service.search({ kind: 'person' }, 'croissant');
    const request = http.expectOne(({ url }) => url.endsWith('/articles/one-off/search'));
    expect(request.request.body).toEqual({ buyer: { kind: 'person' }, text: 'croissant' });
    request.flush({ articles: [] });
    await expect(answer).resolves.toEqual({ articles: [] });
  });

  it('ne tarife pas un client pas encore choisi', () => {
    const newBuyer = blankNewBuyer('person');
    const draft = { companyId: null, oneOffBuyerId: null, newBuyer };
    expect(billableBuyerOf({ ...draft, mode: 'company' })).toBeNull();
    expect(billableBuyerOf({ ...draft, mode: 'one_off_new' })).toEqual({ kind: 'person' });
  });
});
