import { type Routes } from '@angular/router';

import { permissionGuard } from '../auth/permission.guard';

/**
 * Les routes de l'**espace Finance** — la société : ses entités, ses factures,
 * Chorus Pro, ses liens de paiement.
 *
 * Mêmes écrans et mêmes gardes que sous `/comptabilite`, d'où ils viennent
 * (`documentation/comptabilite/plan-espace-lfd-et-espace-lfc.md`, § 2.9) :
 * `b2b_accounting:read` à l'entrée, `pay_link_test:read` en plus sur l'essai.
 * Les anciennes adresses redirigent (`legacy-finance.redirect.ts`).
 */
export const financeRoutes: Routes = [
  {
    path: 'finance',
    canActivate: [permissionGuard('b2b_accounting:read')],
    title: 'Finance — LFC B2B admin',
    loadComponent: () => import('./finance-page/finance-page').then((m) => m.FinancePage),
    children: [
      // Les entités juridiques, jusqu'au tableau de bord Finance (L4).
      { path: '', pathMatch: 'full', redirectTo: 'entites-juridiques' },
      {
        path: 'entites-juridiques',
        title: 'Entités juridiques — LFC B2B admin',
        loadComponent: () =>
          import('../comptabilite/entites-juridiques/entites-juridiques-page').then(
            (m) => m.EntitesJuridiquesPage,
          ),
      },
      {
        // La fiche reste entière tant que `legal-entities` ne sert pas sa
        // lecture (L3a) : ses cartes du prélèvement LFC y sont encore.
        path: 'entites-juridiques/:id',
        title: 'Entité juridique — LFC B2B admin',
        loadComponent: () =>
          import('../comptabilite/entites-juridiques/detail/legal-entity-detail-page').then(
            (m) => m.LegalEntityDetailPage,
          ),
      },
      {
        path: 'recap-des-factures',
        title: 'Récap des factures — LFC B2B admin',
        loadComponent: () =>
          import('../comptabilite/recap-des-factures/recap-des-factures-page').then(
            (m) => m.RecapDesFacturesPage,
          ),
      },
      {
        path: 'factures/:id',
        title: 'Facture — LFC B2B admin',
        loadComponent: () =>
          import('../comptabilite/facture-emise/facture-emise-page').then(
            (m) => m.FactureEmisePage,
          ),
      },
      {
        path: 'chorus-pro',
        title: 'Chorus Pro — LFC B2B admin',
        loadComponent: () =>
          import('../comptabilite/chorus-pro/chorus-pro-page/chorus-pro-page').then(
            (m) => m.ChorusProPage,
          ),
      },
      {
        // Servis par le commerce tant que la destination au choix n'est pas
        // bâtie (décidé par Hugo le 2026-12-10, Q4).
        path: 'liens-de-paiement',
        title: 'Liens de paiement — LFC B2B admin',
        loadComponent: () =>
          import('../comptabilite/liens-de-paiement/liens-de-paiement-page').then(
            (m) => m.LiensDePaiementPage,
          ),
      },
      {
        path: 'lien-de-paiement-d-essai',
        canActivate: [permissionGuard('pay_link_test:read')],
        title: "Lien de paiement d'essai — LFC B2B admin",
        loadComponent: () =>
          import('../comptabilite/lien-de-paiement-d-essai/lien-de-paiement-d-essai-page').then(
            (m) => m.LienDePaiementDEssaiPage,
          ),
      },
    ],
  },
];
