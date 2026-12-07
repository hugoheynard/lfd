import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';

import { AuthFacade } from '../../auth/auth.facade';
import { EmailCodeEntry } from './email-code-entry';

describe('EmailCodeEntry', () => {
  let calls: string[];
  let navigated: string[];

  function boot(authenticated: boolean, fragment: string | null = null): void {
    calls = [];
    navigated = [];
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [EmailCodeEntry],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { fragment } } },
        {
          provide: AuthFacade,
          useValue: {
            isAuthenticated: signal(authenticated),
            continueWithEmailCode: (target: string, hint?: string): void => {
              calls.push(`code:${target}:${hint ?? '—'}`);
            },
          },
        },
      ],
    });
    TestBed.inject(Router).navigateByUrl = (url): Promise<boolean> => {
      navigated.push(String(url));
      return Promise.resolve(true);
    };
    const fixture = TestBed.createComponent(EmailCodeEntry);
    fixture.detectChanges();
    TestBed.tick();
  }

  it('sans fragment, part aussitôt sur la connexion par code sans souffler d’adresse', () => {
    boot(false);

    expect(calls).toEqual(['code:/accueil:—']);
    expect(navigated).toEqual([]);
  });

  /**
   * Régression : l'invité tapait une autre adresse que celle de l'invitation et
   * entrait dans un compte neuf, sans société (CCAS, 2026-12-07).
   */
  it('souffle à Auth0 l’adresse invitée portée par le fragment', () => {
    boot(false, 'dumont.c%40valdisere.fr');

    expect(calls).toEqual(['code:/accueil:dumont.c@valdisere.fr']);
  });

  it('ignore un fragment qui n’est pas une adresse', () => {
    boot(false, 'section-2');

    expect(calls).toEqual(['code:/accueil:—']);
  });

  it('ignore un fragment mal encodé', () => {
    boot(false, '%E0%A4%A');

    expect(calls).toEqual(['code:/accueil:—']);
  });

  it('qui est déjà entré va à l’accueil de son espace, sans repasser par Auth0', () => {
    boot(true);

    expect(calls).toEqual([]);
    expect(navigated).toEqual(['/accueil']);
  });
});
