import { inject } from '@angular/core';
import { Router, type Params, type UrlSegment, type UrlTree } from '@angular/router';

/**
 * Où mène chaque onglet de l'ancienne page `/comptabilite/rattrapages`, par
 * le mot que son adresse portait (`?onglet=…`) : tout vit dans Commandes, la
 * validation finale comprise (`plan-validation-finale.md`).
 */
const DESTINATIONS: Readonly<Record<string, string>> = {
  'a-constater': '/commandes/a-constater',
  'arrets-ouverts': '/commandes/a-constater',
  'a-valider': '/commandes/rattrapages-a-valider',
  'mes-propositions': '/commandes/rattrapages-a-valider',
  // Le taux par le flux s'ouvre depuis les statistiques de la liste.
  statistiques: '/commandes',
  clotures: '/commandes/a-pointer',
  restaurants: '/commandes/a-pointer',
};

/**
 * **Une ancienne adresse mène toujours quelque part.** Un favori, un lien
 * collé dans une conversation, un onglet resté ouvert : l'adresse en
 * production `/comptabilite/rattrapages?onglet=a-constater&client=port` ouvre
 * `/commandes/a-constater?q=port`. Sans onglet, ou un onglet inconnu :
 * « À pointer », qui a repris le pointage.
 */
export function legacyAdjustmentsRedirect(redirect: { readonly queryParams: Params }): UrlTree {
  const onglet: unknown = redirect.queryParams['onglet'];
  const client: unknown = redirect.queryParams['client'];
  const target =
    (typeof onglet === 'string' ? DESTINATIONS[onglet] : undefined) ?? '/commandes/a-pointer';
  const params: Params = {};
  if (onglet === 'restaurants') params['volet'] = 'restaurants';
  if (typeof client === 'string' && target !== '/commandes') params['q'] = client;
  return inject(Router).createUrlTree([target], { queryParams: params });
}

/** `/comptabilite/pointage` et son volet Restaurants : le client cherché suit, pas la vue ni le jour. */
export function legacyPointageRedirect(redirect: {
  readonly url: readonly UrlSegment[];
  readonly queryParams: Params;
}): UrlTree {
  const client: unknown = redirect.queryParams['client'];
  const params: Params = {};
  if (redirect.url.at(-1)?.path === 'restaurants') params['volet'] = 'restaurants';
  if (typeof client === 'string') params['q'] = client;
  return inject(Router).createUrlTree(['/commandes/a-pointer'], { queryParams: params });
}
