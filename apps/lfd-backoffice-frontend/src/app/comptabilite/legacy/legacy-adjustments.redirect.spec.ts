import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';

import { legacyAdjustmentsRedirect, legacyPointageRedirect } from './legacy-adjustments.redirect';

/**
 * Les adresses de l'ancienne page des rattrapages, en production jusqu'au
 * 2026-12-06, mènent à leur nouvel endroit.
 */
function redirect(queryParams: Readonly<Record<string, string>>): string {
  const tree = TestBed.runInInjectionContext(() => legacyAdjustmentsRedirect({ queryParams }));
  return TestBed.inject(Router).serializeUrl(tree);
}

describe('legacyPointageRedirect', () => {
  it.each([
    ['/comptabilite/pointage', '/commandes/a-pointer'],
    ['/comptabilite/pointage?client=port&jour=2026-12-01', '/commandes/a-pointer?q=port'],
    ['/comptabilite/pointage/restaurants', '/commandes/a-pointer?volet=restaurants'],
  ])('%s mène à %s', async (from, to) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'comptabilite',
            children: [
              { path: 'pointage', pathMatch: 'full', redirectTo: legacyPointageRedirect },
              { path: 'pointage/restaurants', redirectTo: legacyPointageRedirect },
            ],
          },
          { path: '**', children: [] },
        ]),
      ],
    });
    const router = TestBed.inject(Router);
    await router.navigateByUrl(from);
    expect(router.url).toBe(to);
  });
});

describe('legacyAdjustmentsRedirect', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  it('« À constater » et « Arrêts ouverts » mènent à /commandes/a-constater', () => {
    expect(redirect({ onglet: 'a-constater' })).toBe('/commandes/a-constater');
    expect(redirect({ onglet: 'arrets-ouverts' })).toBe('/commandes/a-constater');
  });

  it('les propositions mènent aux rattrapages à valider, avec le client cherché', () => {
    expect(redirect({ onglet: 'mes-propositions', client: 'port' })).toBe(
      '/commandes/rattrapages-a-valider?q=port',
    );
  });

  it('les statistiques mènent à la liste, d’où le taux s’ouvre', () => {
    expect(redirect({ onglet: 'statistiques' })).toBe('/commandes');
  });

  it('le pointage mène à « À pointer », avec son client ; sans onglet, aussi', () => {
    expect(redirect({ onglet: 'clotures', vue: 'cloture', client: 'port' })).toBe(
      '/commandes/a-pointer?q=port',
    );
    expect(redirect({ jour: '2026-12-01' })).toBe('/commandes/a-pointer');
    expect(redirect({ onglet: 'restaurants' })).toBe('/commandes/a-pointer?volet=restaurants');
  });
});
