import { type Routes } from '@angular/router';

import { anyPermissionGuard, permissionGuard } from '../auth/permission.guard';

/**
 * Les routes de l'**espace Finance** — la société : ses entités, ses factures,
 * Chorus Pro, ses liens de paiement.
 *
 * Chaque écran exige exactement ce qu'exigent les routes d'API qu'il lit
 * (`documentation/comptabilite/plan-espace-lfd-et-espace-lfc.md`, § 2.10) :
 * l'un ou l'autre droit à l'entrée, qui ouvre au moins une vue ;
 * `company_finance:read` sur le tableau de bord, les entités, Chorus Pro et
 * les liens de paiement, qui ne lisent que des contrôleurs Finance seuls ;
 * `b2b_accounting:read` sur le récap et la fiche d'une facture, dont les
 * routes sont partagées avec La Folie Coffee ;
 * `pay_link_test:read` en plus sur l'essai ; `manual_invoices` sur les factures
 * libres et leurs articles (`plan-facture-libre.md`, § 2.12 septies), plus
 * `company_finance:read` là où l'écran lit les entités ou les activités. Les
 * anciennes adresses redirigent
 * (`legacy-finance.redirect.ts`).
 */
export const financeRoutes: Routes = [
  {
    path: 'finance',
    canActivate: [
      anyPermissionGuard('company_finance:read', 'b2b_accounting:read', 'manual_invoices:read'),
    ],
    title: 'Comptabilité — LFC B2B admin',
    loadComponent: () => import('./finance-page/finance-page').then((m) => m.FinancePage),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'tableau-de-bord' },
      {
        path: 'tableau-de-bord',
        canActivate: [permissionGuard('company_finance:read')],
        title: 'Tableau de bord Finance — LFC B2B admin',
        loadComponent: () =>
          import('./finance-dashboard-page/finance-dashboard-page').then(
            (m) => m.FinanceDashboardPage,
          ),
      },
      {
        path: 'entites-juridiques',
        canActivate: [permissionGuard('company_finance:read')],
        title: 'Entités juridiques — LFC B2B admin',
        loadComponent: () =>
          import('../comptabilite/entites-juridiques/entites-juridiques-page').then(
            (m) => m.EntitesJuridiquesPage,
          ),
      },
      {
        // La société seule, lue chez `legal-entities` ; son prélèvement LFC
        // est sous `/comptabilite/entites/:id/prelevement`.
        path: 'entites-juridiques/:id',
        canActivate: [permissionGuard('company_finance:read')],
        title: 'Entité juridique — LFC B2B admin',
        loadComponent: () =>
          import('../comptabilite/entites-juridiques/detail/legal-entity-detail-page').then(
            (m) => m.LegalEntityDetailPage,
          ),
      },
      {
        path: 'recap-des-factures',
        // Routes d'API partagées avec La Folie Coffee : `b2b_accounting` seul.
        canActivate: [permissionGuard('b2b_accounting:read')],
        title: 'Récap des factures — LFC B2B admin',
        loadComponent: () =>
          import('../comptabilite/recap-des-factures/recap-des-factures-page').then(
            (m) => m.RecapDesFacturesPage,
          ),
      },
      {
        // Les factures au virement échues sans virement reçu, toutes sociétés
        // (`le-paiement-par-virement.md`) : une lecture.
        path: 'virements-en-retard',
        canActivate: [permissionGuard('b2b_accounting:read')],
        title: 'Virements en retard — LFC B2B admin',
        loadComponent: () =>
          import('../comptabilite/virements-en-retard/virements-en-retard-page').then(
            (m) => m.VirementsEnRetardPage,
          ),
      },
      {
        // Un pain.008 sur un de nos établissements (`prelevement-sepa.md`, § 7 bis).
        // Les gestes demandent `collection_test:write`.
        path: 'prelevement-d-essai',
        canActivate: [
          permissionGuard('b2b_accounting:read'),
          permissionGuard('collection_test:read'),
        ],
        title: "Prélèvement d'essai — LFC B2B admin",
        loadComponent: () =>
          import('../comptabilite/prelevement-d-essai/prelevement-d-essai-page').then(
            (m) => m.PrelevementDEssaiPage,
          ),
      },
      {
        // Les sociétés à nous, que seul l'essai vise : ouverte depuis l'essai,
        // sans entrée de menu.
        path: 'nos-etablissements',
        canActivate: [
          permissionGuard('b2b_accounting:read'),
          permissionGuard('collection_test:read'),
        ],
        title: 'Nos établissements — LFC B2B admin',
        loadComponent: () =>
          import('../comptabilite/nos-etablissements/nos-etablissements-page').then(
            (m) => m.NosEtablissementsPage,
          ),
      },
      {
        path: 'codes-comptables',
        canActivate: [permissionGuard('company_finance:read')],
        title: 'Codes comptables — LFC B2B admin',
        loadComponent: () =>
          import('../comptabilite/codes-comptables/codes-comptables-page').then(
            (m) => m.CodesComptablesPage,
          ),
      },
      {
        path: 'factures/:id',
        // Routes d'API partagées avec La Folie Coffee : `b2b_accounting` seul.
        canActivate: [permissionGuard('b2b_accounting:read')],
        title: 'Facture — LFC B2B admin',
        loadComponent: () =>
          import('../comptabilite/facture-emise/facture-emise-page').then(
            (m) => m.FactureEmisePage,
          ),
      },
      {
        path: 'factures-libres',
        canActivate: [permissionGuard('manual_invoices:read')],
        title: 'Factures libres — LFC B2B admin',
        loadComponent: () =>
          import('./manual-invoicing/manual-invoices-page/manual-invoices-page').then(
            (m) => m.ManualInvoicesPage,
          ),
      },
      {
        // Avant `:id`. La saisie lit les entités et les activités (`company_finance`).
        path: 'factures-libres/nouvelle',
        canActivate: [
          permissionGuard('manual_invoices:write'),
          permissionGuard('company_finance:read'),
        ],
        title: 'Nouvelle facture libre — LFC B2B admin',
        loadComponent: () =>
          import('./manual-invoicing/new-manual-invoice-page/new-manual-invoice-page').then(
            (m) => m.NewManualInvoicePage,
          ),
      },
      {
        path: 'factures-libres/:id',
        canActivate: [permissionGuard('manual_invoices:read')],
        title: 'Facture libre — LFC B2B admin',
        loadComponent: () =>
          import('./manual-invoicing/manual-invoice-page/manual-invoice-page').then(
            (m) => m.ManualInvoicePage,
          ),
      },
      {
        path: 'devis',
        canActivate: [permissionGuard('manual_invoices:read')],
        title: 'Devis — LFC B2B admin',
        loadComponent: () =>
          import('./manual-invoicing/manual-quotes-page/manual-quotes-page').then(
            (m) => m.ManualQuotesPage,
          ),
      },
      {
        // Avant `:id`. La saisie du devis est celle de la facture libre (`company_finance`).
        path: 'devis/nouveau',
        canActivate: [
          permissionGuard('manual_invoices:write'),
          permissionGuard('company_finance:read'),
        ],
        data: { mode: 'quote' },
        title: 'Nouveau devis — LFC B2B admin',
        loadComponent: () =>
          import('./manual-invoicing/new-manual-invoice-page/new-manual-invoice-page').then(
            (m) => m.NewManualInvoicePage,
          ),
      },
      {
        path: 'devis/:id/modifier',
        canActivate: [
          permissionGuard('manual_invoices:write'),
          permissionGuard('company_finance:read'),
        ],
        data: { mode: 'quote' },
        title: 'Modifier le devis — LFC B2B admin',
        loadComponent: () =>
          import('./manual-invoicing/new-manual-invoice-page/new-manual-invoice-page').then(
            (m) => m.NewManualInvoicePage,
          ),
      },
      {
        path: 'devis/:id',
        canActivate: [permissionGuard('manual_invoices:read')],
        title: 'Devis — LFC B2B admin',
        loadComponent: () =>
          import('./manual-invoicing/manual-quote-page/manual-quote-page').then(
            (m) => m.ManualQuotePage,
          ),
      },
      {
        // Les articles nomment leur activité (`company_finance`).
        path: 'articles',
        canActivate: [
          permissionGuard('manual_invoices:read'),
          permissionGuard('company_finance:read'),
        ],
        title: 'Articles — LFC B2B admin',
        loadComponent: () =>
          import('./manual-invoicing/articles-page/articles-page').then((m) => m.ArticlesPage),
      },
      {
        path: 'activites',
        canActivate: [permissionGuard('company_finance:read')],
        title: 'Activités — LFC B2B admin',
        loadComponent: () =>
          import('./manual-invoicing/activities-page/activities-page').then(
            (m) => m.ActivitiesPage,
          ),
      },
      {
        path: 'chorus-pro',
        canActivate: [permissionGuard('company_finance:read')],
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
        canActivate: [permissionGuard('company_finance:read')],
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
