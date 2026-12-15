import { type Routes } from '@angular/router';

import { permissionGuard } from '../auth/permission.guard';
import { LEGACY_FINANCE_REDIRECTS } from '../finance/legacy-finance.redirect';
import { legacyAdjustmentsRedirect } from './rattrapages/rattrapages-page/legacy-adjustments.redirect';

/**
 * Les routes de l'**espace Comptabilité**.
 *
 * Un seul droit à l'entrée (`b2b_accounting:read`), et une garde par vue là
 * seulement où la vue relève d'un autre mur — le pointage
 * (`b2b_accounting_adjustments:read`). Les limites de prix
 * (`lfc_price_limits:read`) en sont parties le 2026-10-26 pour Gestion
 * Boutique (décision de Hugo). Le reste n'en porte pas :
 * contrairement à l'Admin, dont les écrans relèvent de deux murs différents,
 * tout ce qui vit ici relève du même — l'identité d'émetteur, ses coordonnées,
 * et bientôt ses factures. Le jour où une vue demandera autre chose, elle
 * portera son `canActivate` comme l'Admin le fait déjà.
 */
export const comptabiliteRoutes: Routes = [
  {
    path: 'comptabilite',
    canActivate: [permissionGuard('b2b_accounting:read')],
    title: 'Comptabilité — LFC B2B admin',
    loadComponent: () =>
      import('./comptabilite-page/comptabilite-page').then((m) => m.ComptabilitePage),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'procedure-de-prelevement' },
      // Les vues de la société, parties dans l'espace Finance : leurs
      // anciennes adresses y mènent, paramètres et requête compris.
      ...LEGACY_FINANCE_REDIRECTS,
      // Le tableau de bord est retiré (décidé par Hugo le 2026-12-15) : son
      // calendrier des rythmes ouvre la procédure, où son adresse mène.
      { path: 'tableau-de-bord', redirectTo: '/comptabilite/procedure-de-prelevement' },
      {
        // Les clients au crédit mensuel, et leur prélèvement bloqué ou non.
        // L'ÉCRITURE demande `b2b_accounting:write` : l'écran masque ses
        // gestes sans ce droit, et le serveur refuse de toute façon.
        path: 'blocages-prelevement',
        title: 'Blocages du prélèvement — LFC B2B admin',
        loadComponent: () =>
          import('./blocages-prelevement/blocages-prelevement-page').then(
            (m) => m.BlocagesPrelevementPage,
          ),
      },
      {
        // LE POINTAGE — les bons vérifiés avant que la facture parte, par date
        // ou par clôture. Son propre droit, `b2b_accounting_adjustments` ; les
        // gestes demandent `:write`, et l'écran les masque sans
        // (le-pointage-et-les-rattrapages.md). L'onglet est dans le chemin.
        path: 'pointage',
        canActivate: [permissionGuard('b2b_accounting_adjustments:read')],
        title: 'Pointage — LFC B2B admin',
        data: { pointageTab: 'closures' },
        loadComponent: () =>
          import('./rattrapages/rattrapages-page/rattrapages-page').then((m) => m.RattrapagesPage),
      },
      {
        // Le pointage des restaurants maison (commandes-a-zero-et-offertes.md, § 8).
        path: 'pointage/restaurants',
        canActivate: [permissionGuard('b2b_accounting_adjustments:read')],
        title: 'Pointage des restaurants — LFC B2B admin',
        data: { pointageTab: 'restaurants' },
        loadComponent: () =>
          import('./rattrapages/rattrapages-page/rattrapages-page').then((m) => m.RattrapagesPage),
      },
      {
        // L'ANCIENNE PAGE, en production jusqu'au 2026-12-06 : chacun de ses
        // onglets mène à son nouvel endroit, dans Commandes ou sous le
        // pointage (plan-rattrapages-dans-commandes.md, lot R4).
        path: 'rattrapages',
        pathMatch: 'full',
        redirectTo: legacyAdjustmentsRedirect,
      },
      {
        // LES PROCÉDURES DE PRÉLÈVEMENT — une ligne par clôture : ouvertes, à
        // venir, closes récentes. `?entite=&lot=` (les anciennes adresses)
        // redirige vers le détail du lot.
        // Plan : documentation/comptabilite/prelevement/plan-page-procedure-de-prelevement.md (§ 11).
        path: 'procedure-de-prelevement',
        title: 'Procédure de prélèvement — LFC B2B admin',
        loadComponent: () =>
          import('./procedure-de-prelevement/procedure-list-page/procedure-list-page').then(
            (m) => m.ProcedureListPage,
          ),
      },
      {
        // LE PRÉLÈVEMENT LFC SUR UNE ENTITÉ — ce que l'application règle sur
        // ce créancier ; la société elle-même se règle sous `/finance`
        // (plan-espace-lfd-et-espace-lfc.md, § 2.3).
        path: 'entites/:id/prelevement',
        title: 'Prélèvement par entité — LFC B2B admin',
        loadComponent: () =>
          import('./entites-juridiques/legal-entity-collection-page/legal-entity-collection-page').then(
            (m) => m.LegalEntityCollectionPage,
          ),
      },
      {
        // LA PROCÉDURE EN COURS D'UNE ENTITÉ — un renvoi, sans écran : la
        // fiche de l'entité ne connaît pas l'identifiant de sa procédure.
        // `?onglet=` suit le renvoi (2026-10-24). Chargé à la demande : la
        // garde importée en tête alourdissait le paquet initial de ~490 ko.
        path: 'procedure-de-prelevement/entite/:entityId',
        loadChildren: () =>
          import('./procedure-de-prelevement/procedure-entity-redirect').then(
            (m) => m.procedureOfEntityRoutes,
          ),
      },
      {
        // UNE PROCÉDURE — le fil d'une clôture, en cinq onglets qui se
        // déverrouillent ; leur état est relu au serveur, jamais stocké.
        // `:id` = entité × clôture. Les gestes demandent `b2b_accounting:write`.
        // Plan : documentation/comptabilite/prelevement/plan-page-procedure-de-prelevement.md (P2, § 11).
        path: 'procedure-de-prelevement/:id',
        title: 'Procédure de prélèvement — LFC B2B admin',
        loadComponent: () =>
          import('./procedure-de-prelevement/procedure-de-prelevement-page').then(
            (m) => m.ProcedureDePrelevementPage,
          ),
      },
      // « Prélèvement du mois » (et son ancienne adresse `lots-de-prelevement`)
      // est retiré le 2026-10-24, sans renvoi (Hugo : « tu dégages son ancienne
      // adresse ») : la procédure de prélèvement en reprend tout.
      {
        // Le dossier d'UNE ligne de prélèvement : son arrêté figé, ouvert
        // depuis le lot. Sous `b2b_accounting`, comme la coquille ; la route
        // serveur n'admet que ce droit, en lecture.
        // Plan : documentation/comptabilite/facturation/le-prelevement-suit-la-facture.md (F4).
        path: 'arretes-de-facturation/:id',
        title: 'Arrêté de facturation — LFC B2B admin',
        loadComponent: () =>
          import('./arrete-de-facturation/arrete-de-facturation-page').then(
            (m) => m.ArreteDeFacturationPage,
          ),
      },
      // La FIDÉLITÉ a quitté cet espace le 2026-10-16 pour Gestion Boutique,
      // sous son droit `lfc_loyalty` : son écran est `/fidelite`.
      // Plan : documentation/comptabilite/fidelite/plan-fidelite-en-gestion-boutique.md, F2.
      // Les LIMITES DE PRIX ont quitté cet espace le 2026-10-26 (décision de
      // Hugo) pour Gestion Boutique : `/limites-de-prix`.
      // La surtaxe et la planche se règlent et se regardent dans les Réglages
      // (décidé par Hugo le 2026-12-15) ; la surtaxe y garde son droit.
      { path: 'surtaxe-de-retard', redirectTo: '/reglages/commandes/surtaxe-de-retard' },
      { path: 'planche-des-documents', redirectTo: '/reglages/comptabilite/documents' },
      {
        // Le dossier de facturation SIMULÉ d'un payeur pour un cycle : la
        // facture en une fois, les bons, les écarts. Sous `b2b_accounting`,
        // comme la coquille ; la route serveur n'admet que ce droit.
        // Plan : documentation/comptabilite/facturation/simulateur-dossier-de-facturation.md (DF4).
        path: 'dossier-de-facturation',
        title: 'Dossier de facturation — LFC B2B admin',
        loadComponent: () =>
          import('./invoice-dossier/invoice-dossier-page').then((m) => m.InvoiceDossierPage),
      },
    ],
  },
];
