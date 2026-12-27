import { type Routes } from '@angular/router';

import { permissionGuard } from '../auth/permission.guard';

/**
 * Les routes de l'**espace Analytics** — ce que les ventes racontent, lu pour
 * comprendre et non pour agir sur un dossier.
 *
 * Un seul droit, à l'entrée (`b2b_growth:read`) : toutes les vues lisent des
 * chiffres de la même matière, et en héritent. `/analytics` mène au
 * chiffre d'affaires, qui a sa propre adresse pour que son entrée du rail ne
 * reste pas allumée sur les vues voisines.
 */
export const analyticsRoutes: Routes = [
  {
    path: 'analytics',
    canActivate: [permissionGuard('b2b_growth:read')],
    title: 'Analytics — LFC B2B admin',
    loadComponent: () => import('./analytics-page/analytics-page').then((m) => m.AnalyticsPage),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'chiffre-d-affaires' },
      {
        // Ce qu'on vient voir d'abord (décidé par Hugo le 2026-12-11).
        path: 'chiffre-d-affaires',
        title: "Chiffre d'affaires — LFC B2B admin",
        loadComponent: () =>
          import('./chiffre-d-affaires/revenue-page/revenue-page').then((m) => m.RevenuePage),
      },
      {
        // Les clients commandent-ils seuls
        // (`documentation/commandes/adoption-marketplace.md`).
        path: 'adoption-marketplace',
        title: 'Adoption marketplace — LFC B2B admin',
        loadComponent: () =>
          import('./adoption-marketplace/order-adoption-page/order-adoption-page').then(
            (m) => m.OrderAdoptionPage,
          ),
      },
      {
        // Ce qui se vend, produit par produit
        // (`documentation/commandes/les-ventes-par-produit.md`).
        path: 'produits',
        title: 'Produits — LFC B2B admin',
        loadComponent: () =>
          import('./produits/product-sales-page/product-sales-page').then(
            (m) => m.ProductSalesPage,
          ),
      },
      {
        // Quand les clients commandent, et qui a un rythme
        // (`documentation/commandes/heures-et-regularite.md`).
        path: 'heures-et-regularite',
        title: 'Heures et régularité — LFC B2B admin',
        loadComponent: () =>
          import('./heures-et-regularite/order-rhythm-page/order-rhythm-page').then(
            (m) => m.OrderRhythmPage,
          ),
      },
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
        title: 'Commandes réglées hors système — LFC B2B admin',
        loadComponent: () =>
          import('./a-regler-en-boutique/shop-till-orders-page/shop-till-orders-page').then(
            (m) => m.ShopTillOrdersPage,
          ),
      },
    ],
  },
];
