import { inject } from '@angular/core';
import { Router, type Params, type Routes, type UrlSegment, type UrlTree } from '@angular/router';

/**
 * **Une ancienne adresse Finance mène toujours quelque part.** Les vues de la
 * société ont quitté `/comptabilite/…` pour `/finance/…` ; un favori, un lien
 * collé ou une notification de la cloche déjà écrite gardent leur chemin, leurs
 * paramètres, leur requête et leur ancre (`#limite-de-depot`).
 */
export function legacyFinanceRedirect(redirect: {
  readonly url: readonly UrlSegment[];
  readonly queryParams: Params;
  readonly fragment: string | null;
}): UrlTree {
  const segments = redirect.url.map((segment) => segment.path);
  return inject(Router).createUrlTree(
    ['/finance', ...segments],
    redirect.fragment === null
      ? { queryParams: redirect.queryParams }
      : { queryParams: redirect.queryParams, fragment: redirect.fragment },
  );
}

/** Les vues parties en Finance, telles que `/comptabilite` les nommait. */
export const LEGACY_FINANCE_PATHS = [
  'entites-juridiques',
  'entites-juridiques/:id',
  'recap-des-factures',
  'factures/:id',
  'chorus-pro',
  'liens-de-paiement',
  'lien-de-paiement-d-essai',
  'virements-en-retard',
  'prelevement-d-essai',
  'nos-etablissements',
] as const;

/** Les renvois, à ranger sous `/comptabilite` — un littéral, que la porte `route-access-table` lit. */
export const LEGACY_FINANCE_REDIRECTS: Routes = [
  { path: 'entites-juridiques', pathMatch: 'full', redirectTo: legacyFinanceRedirect },
  { path: 'entites-juridiques/:id', pathMatch: 'full', redirectTo: legacyFinanceRedirect },
  { path: 'recap-des-factures', pathMatch: 'full', redirectTo: legacyFinanceRedirect },
  { path: 'factures/:id', pathMatch: 'full', redirectTo: legacyFinanceRedirect },
  { path: 'chorus-pro', pathMatch: 'full', redirectTo: legacyFinanceRedirect },
  { path: 'liens-de-paiement', pathMatch: 'full', redirectTo: legacyFinanceRedirect },
  { path: 'lien-de-paiement-d-essai', pathMatch: 'full', redirectTo: legacyFinanceRedirect },
  { path: 'virements-en-retard', pathMatch: 'full', redirectTo: legacyFinanceRedirect },
  { path: 'prelevement-d-essai', pathMatch: 'full', redirectTo: legacyFinanceRedirect },
  { path: 'nos-etablissements', pathMatch: 'full', redirectTo: legacyFinanceRedirect },
];
