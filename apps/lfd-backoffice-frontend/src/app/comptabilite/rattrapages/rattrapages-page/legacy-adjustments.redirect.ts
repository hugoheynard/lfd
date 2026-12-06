import { inject } from '@angular/core';
import { Router, type Params, type UrlTree } from '@angular/router';

/**
 * Où mène chaque onglet de l'ancienne page `/comptabilite/rattrapages`, par
 * le mot que son adresse portait (`?onglet=…`). Les rattrapages vivent dans
 * Commandes, le pointage sous `/comptabilite/pointage` (décidé par Hugo le
 * 2026-12-06, `plan-rattrapages-dans-commandes.md`, lot R4).
 */
const DESTINATIONS: Readonly<Record<string, string>> = {
  'a-constater': '/commandes/a-constater',
  'arrets-ouverts': '/commandes/a-constater',
  'a-valider': '/commandes/rattrapages-a-valider',
  'mes-propositions': '/commandes/rattrapages-a-valider',
  // Le taux par le flux s'ouvre depuis les statistiques de la liste.
  statistiques: '/commandes',
  clotures: '/comptabilite/pointage',
  restaurants: '/comptabilite/pointage/restaurants',
};

/** Les paramètres du pointage, qui le suivent dans sa nouvelle adresse. */
const POINTAGE_PARAMS = ['vue', 'jour', 'client'] as const;

/**
 * **Une ancienne adresse mène toujours quelque part.** Un favori, un lien
 * collé dans une conversation, un onglet resté ouvert : l'adresse en
 * production `/comptabilite/rattrapages?onglet=a-constater&client=port` ouvre
 * `/commandes/a-constater?q=port`. Sans onglet, ou un onglet inconnu : le
 * pointage, qui était l'écran de la page.
 */
export function legacyAdjustmentsRedirect(redirect: { readonly queryParams: Params }): UrlTree {
  const onglet: unknown = redirect.queryParams['onglet'];
  const client: unknown = redirect.queryParams['client'];
  const target =
    (typeof onglet === 'string' ? DESTINATIONS[onglet] : undefined) ?? '/comptabilite/pointage';
  const params: Params = {};
  if (target.startsWith('/comptabilite/pointage')) {
    for (const key of POINTAGE_PARAMS) {
      const value: unknown = redirect.queryParams[key];
      if (typeof value === 'string') params[key] = value;
    }
  } else if (typeof client === 'string' && target !== '/commandes') {
    params['q'] = client;
  }
  return inject(Router).createUrlTree([target], { queryParams: params });
}
