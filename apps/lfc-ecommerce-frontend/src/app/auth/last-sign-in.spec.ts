import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import { writeLastConnection } from './auth-redirect';
import { forgetLastSignInIf, lastSignInInterceptor, readLastSignIn } from './last-sign-in';

describe('lastSignInInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([lastSignInInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    backend.verify();
    localStorage.clear();
  });

  async function answerMe(status: number): Promise<void> {
    const call = firstValueFrom(http.get('https://api.test/me')).catch(() => null);
    backend
      .expectOne('https://api.test/me')
      .flush(status === 200 ? {} : { code: 'x' }, { status, statusText: 'x' });
    await call;
  }

  it('ne sait rien avant une première session acceptée', () => {
    expect(readLastSignIn()).toBeNull();
  });

  it('retient le moyen quand l’API accepte la session', async () => {
    writeLastConnection('google-oauth2');

    await answerMe(200);

    expect(readLastSignIn()).toBe('google');
  });

  /**
   * Régression : un client essayait un autre moyen que celui de son compte,
   * était refusé, et ne savait plus lequel reprendre (2026-12-04).
   */
  it('🔴 un essai refusé ne remplace pas le moyen qui a marché', async () => {
    writeLastConnection('google-oauth2');
    await answerMe(200);

    writeLastConnection('email');
    await answerMe(409);

    expect(readLastSignIn()).toBe('google');
  });

  it('ignore les autres lectures', async () => {
    writeLastConnection('email');
    const call = firstValueFrom(http.get('https://api.test/me/feature-levels'));
    backend.expectOne('https://api.test/me/feature-levels').flush({});
    await call;

    expect(readLastSignIn()).toBeNull();
  });

  it('ignore une connexion qu’il ne sait pas nommer', async () => {
    writeLastConnection('inconnue');

    await answerMe(200);

    expect(readLastSignIn()).toBeNull();
  });

  /**
   * Régression : un client a retiré Google de son compte, et le rappel l'aurait
   * renvoyé vers Google, désormais refusé (2026-12-04).
   */
  it('🔴 oublie le moyen qu’on vient de détacher, et lui seul', async () => {
    writeLastConnection('google-oauth2');
    await answerMe(200);

    forgetLastSignInIf('email');
    expect(readLastSignIn()).toBe('google');

    forgetLastSignInIf('google-oauth2');
    expect(readLastSignIn()).toBeNull();
  });
});
