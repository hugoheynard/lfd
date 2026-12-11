import { type Routes } from '@angular/router';

import { permissionGuard } from '../auth/permission.guard';

/**
 * Les routes de l'**espace Analytics** — ce que les ventes racontent, lu pour
 * comprendre et non pour agir sur un dossier.
 *
 * Un seul droit, à l'entrée (`b2b_growth:read`) : les quatre vues lisent des
 * chiffres de la même matière, et en héritent. `/analytics` mène à la
 * croissance, qui a sa propre adresse pour que son entrée du rail ne reste pas
 * allumée sur les vues voisines.
 */
export const analyticsRoutes: Routes = [
  {
    path: 'analytics',
    canActivate: [permissionGuard('b2b_growth:read')],
    title: 'Analytics — LFC B2B admin',
    loadComponent: () => import('./analytics-page/analytics-page').then((m) => m.AnalyticsPage),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'croissance' },
      {
        path: 'croissance',
        title: 'Croissance — LFC B2B admin',
        loadComponent: () => import('./croissance/croissance-page').then((m) => m.CroissancePage),
      },
      {
        // Des chiffres agrégés sur la clientèle
        // (`documentation/recommandation-produit/audiences.md`).
        path: 'audiences',
        title: 'Audiences — LFC B2B admin',
        loadComponent: () =>
          import('./audiences/audiences-page/audiences-page').then((m) => m.AudiencesPage),
      },
      {
        path: 'sur-mesure',
        title: 'Sur mesure — LFC B2B admin',
        loadComponent: () =>
          import('./sur-mesure/made-to-order-page/made-to-order-page').then(
            (m) => m.MadeToOrderPage,
          ),
      },
      {
        // Un suivi À PART du CA web
        // (`commande-particulier-reglee-en-boutique.md`, § 4.2).
        path: 'a-regler-en-boutique',
        title: 'À régler en boutique — LFC B2B admin',
        loadComponent: () =>
          import('./a-regler-en-boutique/shop-till-orders-page/shop-till-orders-page').then(
            (m) => m.ShopTillOrdersPage,
          ),
      },
    ],
  },
];
