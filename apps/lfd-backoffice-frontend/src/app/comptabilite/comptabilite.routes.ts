import { type Routes } from '@angular/router';

import { permissionGuard } from '../auth/permission.guard';
import { LEGACY_FINANCE_REDIRECTS } from '../finance/legacy-finance.redirect';
import { legacyAdjustmentsRedirect } from './rattrapages/rattrapages-page/legacy-adjustments.redirect';

/**
 * Les routes de l'**espace Comptabilité**.
 *
 * Un seul droit à l'entrée (`b2b_accounting:read`), et une garde par vue là
 * seulement où la vue relève d'un autre mur — la surtaxe de retard
 * (`b2b_late_fee:read`, 2026-09-29). Les limites de prix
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
      { path: '', pathMatch: 'full', redirectTo: 'tableau-de-bord' },
      // Les vues de la société, parties dans l'espace Finance : leurs
      // anciennes adresses y mènent, paramètres et requête compris.
      ...LEGACY_FINANCE_REDIRECTS,
      {
        // LA PORTE DE L'ESPACE. Elle ouvrait sur les entités juridiques — un
        // écran de RÉGLAGE, qu'on visite trois fois dans une vie. Arriver là
        // chaque matin donnait à l'espace l'allure d'un panneau de
        // configuration.
        path: 'tableau-de-bord',
        title: 'Comptabilité — LFC B2B admin',
        loadComponent: () =>
          import('./tableau-de-bord/tableau-de-bord-page').then((m) => m.TableauDeBordPage),
      },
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
        // Les factures au virement non réglées après leur échéance (plan
        // le-paiement-par-virement.md, V8, C7) : une lecture.
        path: 'virements-en-retard',
        title: 'Virements en retard — LFC B2B admin',
        loadComponent: () =>
          import('./virements-en-retard/virements-en-retard-page').then(
            (m) => m.VirementsEnRetardPage,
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
      {
        // LE PRÉLÈVEMENT D'ESSAI — un pain.008 d'un débit sur un de nos
        // établissements. Sous `collection_test`, PAS `b2b_accounting` seul :
        // la vue porte son garde. Les gestes demandent `collection_test:write`.
        // Plan : documentation/comptabilite/prelevement/plan-prelevement-d-essai.md.
        path: 'prelevement-d-essai',
        canActivate: [permissionGuard('collection_test:read')],
        title: "Prélèvement d'essai — LFC B2B admin",
        loadComponent: () =>
          import('./prelevement-d-essai/prelevement-d-essai-page').then(
            (m) => m.PrelevementDEssaiPage,
          ),
      },
      {
        // NOS ÉTABLISSEMENTS — les sociétés à nous (Q1), et la décision écrite
        // de pré-notification (Q6). Même garde que l'outil d'essai.
        path: 'nos-etablissements',
        canActivate: [permissionGuard('collection_test:read')],
        title: 'Nos établissements — LFC B2B admin',
        loadComponent: () =>
          import('./nos-etablissements/nos-etablissements-page').then(
            (m) => m.NosEtablissementsPage,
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
      {
        // La surtaxe de retard — ce qu'une dérogation coûte. Venue des Réglages
        // le 2026-09-29 avec son propre droit, `b2b_late_fee` (Hugo) : ni
        // `b2b_settings`, ni `b2b_accounting`. Enregistrer demande
        // `b2b_late_fee:write` ; l'écran masque le bouton sans lui.
        path: 'surtaxe-de-retard',
        canActivate: [permissionGuard('b2b_late_fee:read')],
        title: 'Surtaxe de retard — LFC B2B admin',
        loadComponent: () =>
          import('./order-late-fee/order-late-fee-page').then((m) => m.OrderLateFeePage),
      },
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
      {
        // La PLANCHE DES DOCUMENTS : les bons et la facture rendus à partir de
        // données d'exemple fixes, pour un contrôle visuel. Sous
        // `b2b_accounting`, comme la coquille ; les routes serveur aussi.
        // Doc : documentation/comptabilite/planche-des-documents.md.
        path: 'planche-des-documents',
        title: 'Planche des documents — LFC B2B admin',
        loadComponent: () =>
          import('./document-specimens/document-specimens-page').then(
            (m) => m.DocumentSpecimensPage,
          ),
      },
    ],
  },
];
