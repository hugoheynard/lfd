import { type Routes } from '@angular/router';

import { permissionGuard } from '../auth/permission.guard';

const CATALOGUE_READ = permissionGuard('folie_shop_catalogue:read');

/**
 * Les routes de l'espace **Folie Shop** — la seconde application, textile et
 * goodies (`documentation/folie-shop/plan-catalogue.md`, § 8.0). Un espace de
 * premier niveau et non une rubrique du référentiel du café : aucun écran du
 * PIM n'y est repris.
 *
 * Chaque écran porte le droit que les routes serveur opposent
 * (`@AdminSurface("folie_shop_catalogue")`) ; les gestes demandent `:write`,
 * que l'écran lit pour les proposer. Toutes les vues sont paresseuses.
 */
export const folieShopRoutes: Routes = [
  {
    path: 'folie-shop',
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'produits' },
      {
        path: 'produits',
        canActivate: [CATALOGUE_READ],
        title: 'Produits — Folie Shop',
        loadComponent: () => import('./products-page/products-page').then((m) => m.ProductsPage),
      },
      {
        path: 'produits/:id',
        canActivate: [CATALOGUE_READ],
        title: 'Produit — Folie Shop',
        loadComponent: () => import('./product-page/product-page').then((m) => m.ProductPage),
      },
      {
        path: 'collections',
        canActivate: [CATALOGUE_READ],
        title: 'Collections — Folie Shop',
        loadComponent: () =>
          import('./collections-page/collections-page').then((m) => m.CollectionsPage),
      },
      {
        path: 'collections/:id',
        canActivate: [CATALOGUE_READ],
        title: 'Collection — Folie Shop',
        loadComponent: () =>
          import('./collection-page/collection-page').then((m) => m.CollectionPage),
      },
      {
        path: 'categories',
        canActivate: [CATALOGUE_READ],
        title: 'Catégories — Folie Shop',
        loadComponent: () =>
          import('./categories-page/categories-page').then((m) => m.CategoriesPage),
      },
      {
        path: 'categories/:id',
        canActivate: [CATALOGUE_READ],
        title: 'Catégorie — Folie Shop',
        loadComponent: () => import('./category-page/category-page').then((m) => m.CategoryPage),
      },
      {
        path: 'tailles',
        canActivate: [CATALOGUE_READ],
        title: 'Grilles de tailles — Folie Shop',
        loadComponent: () =>
          import('./size-charts-page/size-charts-page').then((m) => m.SizeChartsPage),
      },
      {
        path: 'tailles/:id',
        canActivate: [CATALOGUE_READ],
        title: 'Grille de tailles — Folie Shop',
        loadComponent: () =>
          import('./size-chart-page/size-chart-page').then((m) => m.SizeChartPage),
      },
      {
        path: 'couleurs',
        canActivate: [CATALOGUE_READ],
        title: 'Couleurs — Folie Shop',
        loadComponent: () => import('./colours-page/colours-page').then((m) => m.ColoursPage),
      },
      {
        path: 'couleurs/:id',
        canActivate: [CATALOGUE_READ],
        title: 'Couleur — Folie Shop',
        loadComponent: () => import('./colour-page/colour-page').then((m) => m.ColourPage),
      },
    ],
  },
];
