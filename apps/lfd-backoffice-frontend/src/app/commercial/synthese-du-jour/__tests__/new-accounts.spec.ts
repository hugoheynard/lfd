import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { NewAccountsReadinessView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { NewAccounts } from '../new-accounts/new-accounts';

const VIEW: NewAccountsReadinessView = {
  date: '2030-01-15',
  accounts: [
    {
      companyId: 'co_1',
      reference: 'C-AAA111',
      name: 'Chalet Kilco',
      entered: 'created',
      gaps: ['no_login', 'no_mercuriale'],
    },
    {
      companyId: 'co_2',
      reference: 'C-BBB222',
      name: 'Hôtel Prêt',
      entered: 'activated',
      gaps: [],
    },
  ],
};

describe('comptes entrés aujourd’hui', () => {
  it('nomme ce qui manque, et dit prêt quand rien ne manque', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    const fixture = TestBed.createComponent(NewAccounts);
    fixture.detectChanges();
    TestBed.inject(HttpTestingController)
      .expectOne((r) => r.url.endsWith('/admin/daily-summary/new-accounts'))
      .flush(VIEW);
    await fixture.whenStable();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Client jamais connecté');
    expect(text).toContain('Pas de mercuriale');
    expect(text).toContain('Prêt à commander');
  });
});
