import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { CardAccountsService } from '../card-accounts.service';

describe('CardAccountsService', () => {
  it('rattache par une adresse encodée, sans corps', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const http = TestBed.inject(HttpTestingController);
    const linked = TestBed.inject(CardAccountsService).link('folie event', 'le1');
    const call = http.expectOne((request) =>
      request.url.endsWith('/payment/admin/card-accounts/folie%20event/entities/le1'),
    );
    expect(call.request.method).toBe('PUT');
    expect(call.request.body).toBeNull();
    call.flush(null);
    await linked;
    http.verify();
  });
});
