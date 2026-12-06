import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';

import { legacyAdjustmentsRedirect } from './legacy-adjustments.redirect';

/**
 * Les adresses de l'ancienne page des rattrapages, en production jusqu'au
 * 2026-12-06, mènent à leur nouvel endroit.
 */
function redirect(queryParams: Readonly<Record<string, string>>): string {
  const tree = TestBed.runInInjectionContext(() => legacyAdjustmentsRedirect({ queryParams }));
  return TestBed.inject(Router).serializeUrl(tree);
}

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

  it('le pointage garde son jour, sa vue et son client ; sans onglet, le pointage', () => {
    expect(redirect({ onglet: 'clotures', vue: 'cloture', client: 'port' })).toBe(
      '/comptabilite/pointage?vue=cloture&client=port',
    );
    expect(redirect({ jour: '2026-12-01' })).toBe('/comptabilite/pointage?jour=2026-12-01');
    expect(redirect({ onglet: 'restaurants' })).toBe('/comptabilite/pointage/restaurants');
  });
});
