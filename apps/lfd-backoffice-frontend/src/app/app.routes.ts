import { inject } from '@angular/core';
import { Router, type Routes } from '@angular/router';
import { NEW_VERSION_BANNER } from '@lfd/front-ops';

import { anyPermissionGuard, permissionGuard } from './auth/permission.guard';
import { comptoirLanding } from './comptoir/comptoir-landing';
import { orderEntryParams } from './commandes/nouvelle-commande/order-entry-return';
import { toRoundsTab } from './livraison/tour-manager/tour-manager-views';
import { resupplyEnabledGuard } from './shared/resupply-switch/resupply-enabled.guard';
import { prodManagerLanding } from './production/prod-manager/prod-manager-views';
import { pendingChangesGuard } from './pim/catalogue/product-form/pending-changes.guard';
import { DEV_TOOLS_ROUTES } from './dev/dev-tools';
import { adminRoutes } from './admin/admin.routes';
import { commercialRoutes } from './commercial/commercial.routes';
import { ficheClientRoutes, nouveauCompteRoutes } from './fiche-client/fiche-client.routes';
import { b2bRoutes } from './b2b/b2b.routes';
import { comptabiliteRoutes } from './comptabilite/comptabilite.routes';
import { financeRoutes } from './finance/finance.routes';
import { pimRoutes } from './pim/pim.routes';
import { reglagesRoutes } from './reglages/reglages.routes';
import { HEADER_SECTION } from './page-name';

/** Les écrans du réassort, fermés interrupteur éteint : retour à l'atterrissage de l'espace. */
const RESUPPLY_COMPTOIR = resupplyEnabledGuard('/comptoir');
const RESUPPLY_PROD_MANAGER = resupplyEnabledGuard('/prod-manager');

/**
 * **L'assemblage des routes** — et, surtout, leur ORDRE.
 *
 * Les sections qui ont un sous-arbre (fiche client, admin, réglages, PIM,
 * commercial) vivent dans un fichier à elles, à côté de ce qu'elles chargent :
 * `pim/pim.routes.ts`, `commercial/commercial.routes.ts`… Le critère est la
 * présence d'ENFANTS, pas la longueur : une page seule n'a pas d'arbre à
 * raconter, et l'extraire ne ferait que déplacer dix lignes en cassant la carte
 * de l'application qu'on lit ici.
 *
 * Ce fichier garde donc ce qu'aucun fichier de section ne peut garantir : la
 * position relative des routes. Angular prend la PREMIÈRE qui correspond et ne
 * revient pas en arrière — trois ordres ci-dessous portent une garantie, et
 * chacun est commenté à l'endroit où il se joue.
 */
/**
 * Les gardes de la commande pro au comptoir : LIRE les clients du comptoir
 * (`b2b_counter:read`) ET passer une commande (`b2b_place_order:write`, sortie
 * de `b2b_orders` le 2026-10-01 — `documentation/livraisons/droits/plan-droits-par-geste.md`, 5.1 bis). L'un sans
 * l'autre ouvrirait un écran dont la moitié des appels répondrait 403
 * (`documentation/comptoir/architecture-commande-au-comptoir.md`, Front). Deux gardes
 * plutôt qu'un garde composé : chacun porte sa permission, que la table des
 * routes relit.
 */
const COUNTER_ORDER_GUARDS = [
  permissionGuard('b2b_counter:read'),
  permissionGuard('b2b_place_order:write'),
];

export const routes: Routes = [
  // LA RACINE (plan-ma-tournee.md, MT-D7 v2) : vers les comptes clients, dont
  // le garde renvoie qui n'y a pas droit vers sa première porte (`LANDINGS`) —
  // le livreur vers sa tournée. `comptes-clients` seul ne correspondait plus à
  // aucune route depuis qu'il est un onglet du Commercial (vérifié le 2026-10-01).
  { path: '', pathMatch: 'full', redirectTo: 'commercial/comptes-clients' },
  // ORDRE ① — avant `ficheClientRoutes` : sans cela « nouveau » serait lu comme
  // un identifiant de société, et la page afficherait « Société introuvable ».
  ...nouveauCompteRoutes,
  {
    // LES OPÉRATIONS DATÉES — Noël, Pâques, la galette — tenues au commerce
    // (`documentation/operations-datees/plan-l-operation-passe-au-commerce.md`,
    // lot 3 bis), sous LEUR droit (`lfc_operations`, Q2). L'écran du
    // référentiel qui tenait cette adresse est retiré le 2026-10-16.
    // `:key` est ciblé par la médiathèque (`carrier-destinations.ts`).
    path: 'operations',
    canActivate: [permissionGuard('lfc_operations:read')],
    title: 'Opérations — LFC B2B admin',
    loadComponent: () =>
      import('./operations/commerce-operations-page/commerce-operations-page').then(
        (m) => m.CommerceOperationsPage,
      ),
  },
  {
    path: 'operations/:key',
    canActivate: [permissionGuard('lfc_operations:read')],
    title: 'Opération — LFC B2B admin',
    loadComponent: () =>
      import('./operations/commerce-operation-page/commerce-operation-page').then(
        (m) => m.CommerceOperationPage,
      ),
  },
  {
    // LA FIDÉLITÉ — le programme de points, ses soldes, ses bons — en Gestion
    // Boutique depuis le 2026-10-16, sous SON droit (`lfc_loyalty`) : la
    // comptabilité ne la garde pas (plan-fidelite-en-gestion-boutique.md, F2).
    path: 'fidelite',
    canActivate: [permissionGuard('lfc_loyalty:read')],
    title: 'Fidélité — LFC B2B admin',
    loadComponent: () => import('./fidelite/fidelite-page').then((m) => m.FidelitePage),
  },
  {
    // LES SUGGESTIONS DÉCIDÉES — « quand le client fait ceci, montre-lui
    // cela » — en Gestion Boutique, sous LEUR droit (`lfc_suggestions`,
    // suggestions-du-staff.md, RS1, 2026-10-18).
    path: 'suggestions',
    canActivate: [permissionGuard('lfc_suggestions:read')],
    title: 'Suggestions — LFC B2B admin',
    loadComponent: () =>
      import('./suggestions/suggestions-page/suggestions-page').then((m) => m.SuggestionsPage),
  },
  {
    // LES FORMULES — des groupes, un article au choix dans chacun — en
    // Gestion Boutique, sous LEUR droit (`shop_bundles`, plan-les-formules.md
    // §5, F2a, 2026-10-19). Même forme que les opérations : la liste, puis la
    // page d'une formule par sa clé. La création est un panneau : la clé est
    // tirée du nom, une adresse `/formules/nouvelle` lui aurait été prise.
    path: 'formules',
    canActivate: [permissionGuard('shop_bundles:read')],
    title: 'Formules — LFC B2B admin',
    loadComponent: () => import('./formules/bundles-page/bundles-page').then((m) => m.BundlesPage),
  },
  {
    path: 'formules/:key',
    canActivate: [permissionGuard('shop_bundles:read')],
    title: 'Formule — LFC B2B admin',
    loadComponent: () => import('./formules/bundle-page/bundle-page').then((m) => m.BundlePage),
  },
  {
    // LA MISE EN AVANT — les incontournables, par audience (Hugo, 2026-10-18),
    // en Gestion Boutique sous `lfc_catalog` : le droit que la route serveur
    // oppose, et dont le libellé nomme déjà la mise en avant.
    path: 'mise-en-avant',
    canActivate: [permissionGuard('lfc_catalog:read')],
    title: 'Mise en avant — LFC B2B admin',
    loadComponent: () =>
      import('./mise-en-avant/featured-page/featured-page').then((m) => m.FeaturedPage),
  },
  {
    // LES LIMITES DE PRIX — pro et publiques — en Gestion Boutique depuis le
    // 2026-10-26 (décision de Hugo), sous LEUR droit (`lfc_price_limits`) :
    // elles n'ont jamais relevé de `b2b_accounting`. Les gestes demandent
    // `lfc_price_limits:write` ; l'écran les masque sans lui.
    // Doc : documentation/comptabilite/prix/limites-de-prix.md.
    path: 'limites-de-prix',
    canActivate: [permissionGuard('lfc_price_limits:read')],
    title: 'Limites de prix — LFC B2B admin',
    loadComponent: () =>
      import('./comptabilite/limites-de-prix/limites-de-prix-page').then(
        (m) => m.LimitesDePrixPage,
      ),
  },
  {
    // LES PROMOTIONS — l'ancienne « Tarification B2B », premier niveau depuis
    // le 2026-10-13 (Hugo), sans le rail de l'e-commerce : on y vient depuis
    // Gestion Boutique. Même mur que l'espace qu'elles ont quitté.
    path: 'promotions',
    canActivate: [permissionGuard('b2b_settings:read')],
    title: 'Règles de prix — LFC B2B admin',
    loadComponent: () =>
      import('./b2b/tarification/tarification-page').then((m) => m.TarificationPage),
  },
  {
    // LE CATALOGUE PUBLIÉ — l'ancien « Catalogue actuel en ligne », premier
    // niveau depuis le 2026-10-15 (H9 de plan-catalogue-synchronise-par-
    // audience.md), sans le rail de l'e-commerce : on y vient depuis Gestion
    // Boutique. Même mur que l'espace qu'il a quitté ; `/b2b/catalogue` y
    // redirige.
    path: 'catalogue-publie',
    canActivate: [permissionGuard('b2b_settings:read')],
    title: 'Catalogue publié — LFC B2B admin',
    loadComponent: () =>
      import('./b2b/catalogue/catalogue-page/catalogue-page').then((m) => m.CataloguePage),
  },
  {
    // La frise vit à côté de la grille, pas dedans : deux façons de lire le
    // même prix. Une route propre la rend partageable par lien.
    path: 'promotions/frise',
    canActivate: [permissionGuard('b2b_settings:read')],
    title: 'Frise des promotions — LFC B2B admin',
    loadComponent: () => import('./b2b/tarification/frise/frise-page').then((m) => m.FrisePage),
  },
  {
    // Le banc d'essai : ce que le prix décidé donne pour ce client-là, à cette
    // quantité-là.
    path: 'promotions/simulateur',
    canActivate: [permissionGuard('b2b_settings:read')],
    title: 'Simulateur de prix — LFC B2B admin',
    loadComponent: () =>
      import('./b2b/tarification/simulateur/simulateur-page').then((m) => m.SimulateurPage),
  },
  {
    // LES PROMOTIONS CIBLÉES — par public, acheminement et portée (`documentation/promotions/promotions.md`, § 2.9, lot L7). Lues sous l'un OU l'autre droit, comme la route
    // serveur ; écrites sous `b2b_pricing:write` seul, « retrait à un point »
    // compris (`documentation/promotions/promotions.md`, § 2.15). L'entrée
    // s'appelle « Promotions » depuis la bascule ; la grille, « Règles de prix ».
    path: 'promotions-ciblees',
    canActivate: [anyPermissionGuard('b2b_pricing:read', 'lfc_site_settings:read')],
    title: 'Promotions — LFC B2B admin',
    loadComponent: () =>
      import('./targeted-promotions/promotions-page/promotions-page').then((m) => m.PromotionsPage),
  },
  {
    // La pose (L8) : la même page que la fiche, sans promotion à relire ;
    // `?pickupId=` pré-remplit « Retrait · ce point ». Déclarée AVANT `:id`,
    // qui l'avalerait sinon.
    path: 'promotions-ciblees/nouvelle',
    canActivate: [permissionGuard('b2b_pricing:write')],
    title: 'Nouvelle promotion — LFC B2B admin',
    loadComponent: () =>
      import('./targeted-promotions/promotion-page/promotion-page').then((m) => m.PromotionPage),
  },
  {
    // La fiche d'une promotion : ses champs, éditables sous `b2b_pricing:write`,
    // désactivés sinon — un seul layout pour la lecture et la saisie.
    path: 'promotions-ciblees/:id',
    canActivate: [anyPermissionGuard('b2b_pricing:read', 'lfc_site_settings:read')],
    title: 'Promotion — LFC B2B admin',
    loadComponent: () =>
      import('./targeted-promotions/promotion-page/promotion-page').then((m) => m.PromotionPage),
  },
  {
    // **Les e-mails** — l'éditeur par blocs (plan-editeur-par-blocs.md, § 6,
    // S5a) : la liste, puis la page d'un e-mail. Premier niveau, au-dessus de
    // la Médiathèque comme au menu. `mail_templates:read` : le mur que les
    // routes serveur `/admin/mail-templates` opposent (S4c) ; enregistrer
    // demande `:write`, que la page lit pour ouvrir son bouton.
    path: 'emails',
    canActivate: [permissionGuard('mail_templates:read')],
    title: 'E-mails — LFC B2B admin',
    loadComponent: () =>
      import('./mail-editor/ui/mail-templates-page/mail-templates-page').then(
        (m) => m.MailTemplatesPage,
      ),
  },
  {
    // **Un espace d'e-mails** (plan-editeur-par-blocs.md § 25, C2/C3,
    // retouche du 2026-11-07) : trois onglets, chacun sa route — Templates,
    // Charte, Expéditeur. La racine de l'espace mène à Templates. Trois et
    // quatre segments, hors de portée de `emails/:template`.
    path: 'emails/espaces/:space',
    pathMatch: 'full',
    redirectTo: '/emails/espaces/:space/templates',
  },
  {
    path: 'emails/espaces/:space/templates',
    canActivate: [permissionGuard('mail_templates:read')],
    title: 'Espace d’e-mails — LFC B2B admin',
    loadComponent: () =>
      import('./mail-editor/ui/mail-space-page/mail-space-page').then((m) => m.MailSpacePage),
  },
  {
    // **La charte d'un espace** (§ 25, C2) : ses réglages, l'aperçu clair /
    // sombre, publier. Même droit que les e-mails (Hugo, 2026-11-07). Un
    // espace inconnu est le 404 nommé du serveur. La garde retient aussi un
    // changement d'onglet quand la charte est modifiée.
    path: 'emails/espaces/:space/charte',
    canActivate: [permissionGuard('mail_templates:read')],
    canDeactivate: [pendingChangesGuard],
    title: 'Charte des e-mails — LFC B2B admin',
    loadComponent: () =>
      import('./mail-editor/ui/mail-charter-page/mail-charter-page').then((m) => m.MailCharterPage),
  },
  {
    // **L'expéditeur d'un espace** (§ 25, C3) : le geste, sous `:write`,
    // est retenu par la carte elle-même.
    path: 'emails/espaces/:space/expediteur',
    canActivate: [permissionGuard('mail_templates:read')],
    title: 'Expéditeur des e-mails — LFC B2B admin',
    loadComponent: () =>
      import('./mail-editor/ui/mail-sender-page/mail-sender-page').then((m) => m.MailSenderPage),
  },
  {
    // **Le suivi des envois** (plan `mail/le-suivi-des-e-mails.md`, T3), sous
    // son droit à part, `mail_sends`. Déclaré AVANT `emails/:template` : sinon
    // « envois » serait lu comme une clé de modèle (aucune ne s'appelle ainsi —
    // les clés sont pointées, `customer.order-ready` ; vérifié le 2026-11-08).
    path: 'emails/envois',
    canActivate: [permissionGuard('mail_sends:read')],
    title: 'Suivi des envois — LFC B2B admin',
    loadComponent: () =>
      import('./mail-editor/ui/mail-sends-page/mail-sends-page').then((m) => m.MailSendsPage),
  },
  {
    // **Les désinscriptions et accords** (plan
    // `mail/la-desinscription-et-l-accord.md`, C4) : l'onglet voisin du suivi,
    // sous le même droit. Déclaré AVANT `emails/:template`, pour la même raison
    // que `emails/envois`.
    path: 'emails/desinscriptions',
    canActivate: [permissionGuard('mail_sends:read')],
    title: 'Désinscriptions et accords — LFC B2B admin',
    loadComponent: () =>
      import('./mail-editor/ui/mail-preferences-page/mail-preferences-page').then(
        (m) => m.MailPreferencesPage,
      ),
  },
  {
    path: 'emails/:template',
    canActivate: [permissionGuard('mail_templates:read')],
    // Un brouillon en cours d'enregistrement ou refusé retient la sortie une
    // fois — le passage à l'onglet Historique compris.
    canDeactivate: [pendingChangesGuard],
    title: 'E-mail — LFC B2B admin',
    loadComponent: () =>
      import('./mail-editor/ui/mail-template-page/mail-template-page').then(
        (m) => m.MailTemplatePage,
      ),
  },
  {
    // **L'onglet Historique d'un e-mail** (Hugo, 2026-11-07) : la page d'un
    // e-mail a deux onglets, Édition (`emails/:template`) et Historique.
    path: 'emails/:template/historique',
    canActivate: [permissionGuard('mail_templates:read')],
    title: 'Historique de l’e-mail — LFC B2B admin',
    loadComponent: () =>
      import('./mail-editor/ui/mail-template-history-page/mail-template-history-page').then(
        (m) => m.MailTemplateHistoryPage,
      ),
  },
  {
    // **Médiathèque** — le fonds d'images, indépendamment de ce qui l'affiche.
    //
    // Route de PREMIER niveau, hors de `pim/`, et c'est une affirmation sur le
    // modèle : les fiches portent des visuels, les familles aussi, et les
    // contenus de la vitrine en porteront. Aucun d'eux ne possède la
    // bibliothèque — le domaine le dit déjà (« ni l'un ni l'autre ne possède la
    // bibliothèque », `shared/domain/value-objects/media.ts`). La ranger sous
    // le référentiel lui donnerait un propriétaire qu'elle n'a pas.
    //
    // ⚠️ La route de l'ÉCRAN reste en français — `mediatheque` — et l'API est
    // passée à `/pim/media` le 2026-09-23. Ce n'est pas une incohérence : dans
    // ce dépôt, le français vit là où des humains lisent (les routes du
    // back-office disent déjà `produits`, `emplacements`, `contextes`,
    // `limites-de-commande`) et l'anglais dans le code et les contrats. On
    // dicte une adresse d'écran ; on n'épelle pas un chemin d'API.
    //
    // `media_library:read` : c'est le mur que la route serveur oppose
    // (`@AdminSurface("media_library")`). Ouvrir l'écran à qui ne l'a pas ne
    // montrerait que des 403. Ce garde demandait `pim_catalog:read` jusqu'au
    // 2026-10-02, trace du temps où le fonds vivait sous le référentiel.
    // L'écran n'appelle que `/media/*` ; le panneau « où sert cette image »
    // NAVIGUE vers les fiches, qui gardent leur propre droit (vérifié le
    // 2026-10-02).
    path: 'mediatheque',
    canActivate: [permissionGuard('media_library:read')],
    title: 'Médiathèque — LFC B2B admin',
    loadComponent: () =>
      import('./mediatheque/ui/mediatheque-page/mediatheque-page').then((m) => m.MediathequePage),
  },
  {
    // **La matrice des allergènes** — premier niveau, HORS de `pim/` : ce
    // parent est gardé par `pim_catalog:read`, et la matrice a SON droit
    // (plan-matrice-des-allergenes.md, Q6) — afficher la matrice au comptoir
    // n'est pas rédiger une fiche. `allergen_matrix:read` est le mur que les
    // trois routes serveur opposent (`@AdminSurface("allergen_matrix")`).
    path: 'matrice-allergenes',
    canActivate: [permissionGuard('allergen_matrix:read')],
    title: 'Matrice des allergènes — LFC B2B admin',
    loadComponent: () =>
      import('./pim/allergen-matrix/allergen-matrix-page/allergen-matrix-page').then(
        (m) => m.AllergenMatrixPage,
      ),
  },
  {
    // **Événements** — les journées d'événement et leurs fiches de fonction
    // (`documentation/evenements/plan-evenements.md`, E1–E2). Route de premier
    // niveau ; chaque écran porte SON droit, celui que les routes serveur
    // opposent (`@AdminSurface("events")`).
    path: 'evenements',
    children: [
      {
        path: '',
        canActivate: [permissionGuard('events:read')],
        title: 'Événements — LFC B2B admin',
        loadComponent: () =>
          import('./evenements/events-page/events-page').then((m) => m.EventsPage),
      },
      {
        path: ':id',
        canActivate: [permissionGuard('events:read')],
        title: 'Événement — LFC B2B admin',
        loadComponent: () => import('./evenements/event-page/event-page').then((m) => m.EventPage),
      },
    ],
  },
  {
    // **Vitrine** — composer les pages de la boutique. Route de PREMIER niveau,
    // hors de l'espace `b2b` : ce parent est gardé par `b2b_settings:read`, et
    // l'ouvrir à la communication, qui compose la vitrine, lui aurait ouvert
    // tous les onglets de l'espace (boutique-rayon-layout.md, D7).
    // L'ancienne adresse `/b2b/contenu/vitrine` y redirige.
    //
    // `b2b_storefront:read` : le mur que la route serveur oppose
    // (`@AdminSurface("b2b_storefront")`). Enregistrer demande `:write`, que
    // l'écran lit pour ouvrir ou fermer son bouton.
    path: 'vitrine',
    canActivate: [permissionGuard('b2b_storefront:read')],
    canDeactivate: [pendingChangesGuard],
    title: 'Vitrine boutique — LFC B2B admin',
    loadComponent: () =>
      import('./contenu/storefront-page/storefront-page').then((m) => m.StorefrontPage),
  },
  {
    // **Textes de la boutique** — reformuler ce que la boutique dit, en trois
    // langues (plan-textes-de-la-boutique.md, §7). Même métier et même droit
    // que la vitrine, donc premier niveau à côté d'elle : `b2b_storefront:read`
    // pour voir, `:write` (lu par l'écran) pour écrire et publier.
    path: 'textes-boutique',
    canActivate: [permissionGuard('b2b_storefront:read')],
    title: 'Textes de la boutique — LFC B2B admin',
    loadComponent: () =>
      import('./textes-boutique/ui/shop-copy-page/shop-copy-page').then((m) => m.ShopCopyPage),
  },
  {
    // **Textes des e-mails** — l'éditeur des e-mails (`/emails`) fait tout ce
    // que l'écran faisait (plan-editeur-par-blocs.md, § 21, bâti le
    // 2026-11-07) : l'ancienne adresse y renvoie, pour les favoris. Le code
    // de l'écran est retiré le même jour.
    path: 'textes-emails',
    pathMatch: 'full',
    redirectTo: '/emails',
  },
  {
    // **Pied de page** — le pied de page de l'app cliente. Parti de l'espace
    // E-commerce (`/b2b/contenu/app-footer`) pour la section Communication le
    // 2026-10-15 (Hugo), au premier niveau comme ses voisines. Droit
    // INCHANGÉ : `b2b_settings:read`, qu'il héritait de l'espace et que la
    // route serveur oppose (`admin-footer-content.controller.ts`). L'ancienne
    // adresse y redirige.
    path: 'pied-de-page',
    canActivate: [permissionGuard('b2b_settings:read')],
    title: 'Pied de page — LFC B2B admin',
    loadComponent: () =>
      import('./contenu/app-footer/app-footer-page').then((m) => m.AppFooterPage),
  },
  {
    // **Contact** — la carte de contact (surtitre, titre, phrase, numéros).
    // Partie de l'espace E-commerce (`/b2b/contact`) pour la section
    // Communication le 2026-10-15 (Hugo). Droit INCHANGÉ : `b2b_contact:read`.
    // Hors de l'espace, elle ne demande plus aussi `b2b_settings:read`, le mur
    // de `/b2b` qu'elle cumulait. L'ancienne adresse y redirige.
    path: 'contact',
    canActivate: [permissionGuard('b2b_contact:read')],
    title: 'Contact — LFC B2B admin',
    loadComponent: () =>
      import('./b2b/contact/contact-page/contact-page').then((m) => m.ContactPage),
  },
  {
    // **Outils agent** — l'écran est l'interrupteur : les outils WebMCP du
    // référentiel ne sont déclarés que par ce composant, donc ils n'existent
    // que tant qu'on est dessus. Route de premier niveau, hors de `pim/` : ce
    // n'est pas un écran du référentiel, c'est un atelier qui le pilote.
    //
    // Le garde demande l'ÉCRITURE pour les deux trousses qui écrivent (le
    // référentiel, la médiathèque) et la LECTURE de la carte de santé pour la
    // troisième, qui ne fait que lire (2026-10-11) ; la LECTURE des comptes
    // clients pour la quatrième, en lecture seule elle aussi (2026-10-12) ; la
    // LECTURE des réglages de livraison pour la flotte (2026-10-14), dont les
    // outils d'écriture ne se déclarent qu'avec `delivery_settings:write` ; la
    // LECTURE des droits pour la trousse « Droits » (2026-10-15), dont les
    // outils d'écriture ne se déclarent qu'avec `staff_access:write` ; la
    // LECTURE des suggestions décidées (2026-10-18), dont les outils
    // d'écriture ne se déclarent qu'avec `lfc_suggestions:write` ; la LECTURE
    // de la croissance pour les audiences (2026-10-18, A1), en lecture seule ; la
    // LECTURE du référentiel pour les ingrédients (2026-10-20), dont les
    // outils d'écriture ne se déclarent qu'avec `pim_catalog:write`.
    // L'un des neuf suffit : la
    // page ne déclare que les trousses dont le compte a le droit.
    path: 'outils-agent',
    canActivate: [
      anyPermissionGuard(
        'pim_catalog:write',
        'media_library:write',
        'ops_health:read',
        'b2b_companies:read',
        'delivery_settings:read',
        'staff_access:read',
        'lfc_suggestions:read',
        'b2b_growth:read',
        'pim_catalog:read',
      ),
    ],
    title: 'Outils agent — LFC B2B admin',
    loadComponent: () =>
      import('./agent/agent-tools-page/agent-tools-page').then((m) => m.AgentToolsPage),
  },
  {
    // TOUTES les commandes, pro et particuliers (page-commandes.md, C2).
    // Les filtres sont des queryParams, liés en `input()` : l'adresse se
    // partage, et le retour depuis le détail la retrouve.
    path: 'commandes',
    pathMatch: 'full',
    canActivate: [permissionGuard('b2b_orders:read')],
    title: 'Commandes — LFC B2B admin',
    loadComponent: () =>
      import('./commandes/orders-list-page/orders-list-page').then((m) => m.OrdersListPage),
  },
  // Les rattrapages, dans la liste des commandes (plan-rattrapages-dans-commandes.md) :
  // leur propre chemin, qui dit où l'on est, et le droit des rattrapages en plus
  // de celui des commandes. AVANT `commandes/:orderId`, qui les prendrait pour
  // un identifiant. `adjustmentsView` arrive dans l'`input()` du même nom.
  {
    path: 'commandes/a-constater',
    canActivate: [
      permissionGuard('b2b_orders:read'),
      permissionGuard('b2b_accounting_adjustments:read'),
    ],
    title: 'À constater — LFC B2B admin',
    data: { adjustmentsView: 'to_confirm' },
    loadComponent: () =>
      import('./commandes/orders-list-page/orders-list-page').then((m) => m.OrdersListPage),
  },
  {
    path: 'commandes/rattrapages-a-valider',
    canActivate: [
      permissionGuard('b2b_orders:read'),
      permissionGuard('b2b_accounting_adjustments:read'),
    ],
    title: 'Rattrapages à valider — LFC B2B admin',
    data: { adjustmentsView: 'adjustments_to_approve' },
    loadComponent: () =>
      import('./commandes/orders-list-page/orders-list-page').then((m) => m.OrdersListPage),
  },
  {
    // Les commandes planifiées manquées sans mode ni heure, à reprendre en
    // saisie (plan-reprise-commande-sans-creneau.md, § 3.1) : sous le droit
    // des paniers des pros, celui de la cloche qui y mène. AVANT
    // `commandes/:orderId`.
    path: 'commandes/a-reprendre',
    canActivate: [permissionGuard('b2b_subscriptions:read')],
    title: 'Commandes planifiées à reprendre — LFC B2B admin',
    loadComponent: () =>
      import('./commandes/unrouted-columns-page/unrouted-columns-page').then(
        (m) => m.UnroutedColumnsPage,
      ),
  },
  {
    // Le détail d'une commande vit AUSSI hors de la fiche client : une commande
    // « zéro friction » n'a pas d'entreprise, donc pas de fiche où la loger.
    //
    // ⚠️ Ce n'est plus le chemin par lequel on ouvre la commande D'UN COMPTE :
    // celle-là s'ouvre sous la coquille (`comptes-clients/:id/commandes/:orderId`)
    // pour ne pas faire perdre le bandeau et les onglets à qui parcourt un
    // dossier. Les deux écrans partagent leur corps, `app-order-view`.
    //
    // `:orderId` et non `:id` : les deux routes lient le même composant de
    // corps, et sous la coquille `:id` désigne déjà la société.
    path: 'commandes/:orderId',
    canActivate: [permissionGuard('b2b_orders:read')],
    title: 'Commande — LFC B2B admin',
    loadComponent: () =>
      import('./commandes/commande-page/commande-page').then((m) => m.AdminCommandePage),
  },
  {
    // Modifier une commande passée (voir `documentation/commandes/modification/modifier-une-commande.md`, § 2.2 « Le chemin d'une modification »).
    // PLEINE PAGE comme la saisie dont elle reprend le parcours, et sous le
    // droit des routes de révision. Une seule route pour les deux cadres : le
    // retour mène au dossier du compte quand la commande en a un.
    path: 'commandes/:orderId/modifier',
    canActivate: [permissionGuard('b2b_place_order:write')],
    title: 'Modifier la commande — LFC B2B admin',
    loadComponent: () =>
      import('./commandes/modifier-commande/modifier-commande-page/modifier-commande-page').then(
        (m) => m.ModifierCommandePage,
      ),
  },
  {
    // Transformer le reliquat d'une commande en commande (`documentation/commandes/reliquat/reliquat.md`, § 6.3) :
    // la saisie garnie du reliquat, ouverte depuis la commande d'origine, sous
    // le droit de la saisie de l'équipe — c'est passer une commande.
    path: 'commandes/:orderId/reliquat',
    canActivate: [permissionGuard('b2b_place_order:write')],
    title: 'Transformer le reliquat — LFC B2B admin',
    loadComponent: () =>
      import('./commandes/backorder-conversion-page/backorder-conversion-page').then(
        (m) => m.BackorderConversionPage,
      ),
  },
  {
    // Transformer le reliquat d'un particulier (même plan, § 5 bis) : en
    // commande réglée à la caisse de la boutique, ou offerte (`?venue=offered`,
    // le droit d'offrir se juge à l'écran et au serveur).
    path: 'commandes/:orderId/reliquat-particulier',
    canActivate: [permissionGuard('b2b_place_order:write')],
    title: 'Transformer le reliquat — LFC B2B admin',
    loadComponent: () =>
      import('./commandes/particular-backorder-conversion-page/particular-backorder-conversion-page').then(
        (m) => m.ParticularBackorderConversionPage,
      ),
  },
  {
    // Les reliquats ouverts, du plus ancien au plus récent (même plan, § 5) :
    // une liste de commandes à reprendre, sous le droit de lire les commandes.
    path: 'reliquats',
    canActivate: [permissionGuard('b2b_orders:read')],
    title: 'Reliquats à traiter — LFC B2B admin',
    loadComponent: () =>
      import('./commandes/backorders-page/backorders-page').then((m) => m.BackordersPage),
  },
  {
    // L'ancienne adresse de la saisie, depuis la fiche : une seule saisie,
    // `/nouvelle-commande/:id` (décidé par Hugo le 2026-11-21), qui ramène au
    // dossier du compte une fois finie.
    path: 'comptes-clients/:id/nouvelle-commande',
    redirectTo: ({ params }) =>
      inject(Router).createUrlTree(['/nouvelle-commande', params['id'] ?? ''], {
        queryParams: orderEntryParams(`/comptes-clients/${String(params['id'])}/commandes`),
      }),
  },
  {
    // La carte de santé de l'écosystème. Route de premier niveau et courte : on
    // y va quand quelque chose cloche, souvent depuis un autre onglet, et
    // parfois en la dictant. `ops:read` et pas `settings:read` — regarder la
    // flotte n'est pas la régler.
    path: 'sante',
    canActivate: [permissionGuard('ops_health:read')],
    title: 'Santé de l’écosystème — LFC B2B admin',
    loadComponent: () => import('./ops/sante-page/sante-page').then((m) => m.SantePage),
  },
  {
    // Les opérations après déploiement (plan-operations-apres-deploiement.md) :
    // SOUS la carte de santé, pour que l'entrée OPS du menu reste allumée.
    // Son propre droit : simuler et appliquer n'est pas regarder la flotte.
    path: 'sante/apres-deploiement',
    canActivate: [permissionGuard('ops_post_deploy:read')],
    title: 'Après déploiement — LFC B2B admin',
    loadComponent: () =>
      import('./ops/apres-deploiement-page/apres-deploiement-page').then(
        (m) => m.ApresDeploiementPage,
      ),
  },
  {
    // 🔴 **Premier niveau, et ce n'est pas un choix d'arborescence.** Ce chemin
    // est une VALEUR : `production-paper.service.ts` l'encode dans le QR de
    // chaque feuille d'atelier, et ces feuilles sont imprimées, en circulation,
    // sur des plans de travail. Le ranger sous `/production/colisage/:reference`
    // ferait tomber en 404 tout le papier déjà sorti — on ne renomme pas une
    // valeur, on la migre (CLAUDE.md §8), et ici la migration coûterait un
    // réimprimage du fournil.
    //
    // Même forme que `retrait/:token` en dessous, et pour la même raison : le
    // segment est encodé dans un code-barres, donc chaque caractère de plus
    // densifie les modules et fragilise le scan.
    //
    // Ce qu'il porte n'est PAS un secret : le numéro de commande est imprimé en
    // clair sur la même feuille. C'est la porte staff qui protège, pas
    // l'ignorance du code — et ça suffit, parce que le colisage est un fait
    // interne, sans seconde partie à représenter.
    //
    // Le mur du colisage (`production_packing`, sorti de `b2b_orders` le
    // 2026-10-01) : scanner une feuille n'est pas un droit de plus.
    path: 'colisage/:reference',
    // 🔴 `:write`, et pas `:read` comme les vues voisines du fournil. Ce n'est
    // pas une incohérence à lisser : le poste de colisage ÉCRIT — il coche des
    // lignes et ferme des commandes, ce que le commerce apprend aussitôt. Une
    // porte en lecture y laisserait entrer quelqu'un à qui l'écran offrirait
    // des gestes que chaque appel refuserait ensuite (rétabli le 2026-09-13,
    // c'était la garde d'origine de cette route).
    canActivate: [permissionGuard('production_packing:write')],
    title: 'Colisage — LFC B2B admin',
    loadComponent: () => import('./production/colisage/colisage').then((m) => m.Colisage),
  },
  {
    // La cible d'un QR de retrait. Route de premier niveau et courte : elle est
    // encodée dans un code-barres, et parfois dictée au téléphone le jour où une
    // caméra refuse de lire. Chaque caractère de plus densifie les modules, donc
    // fragilise le scan — ce n'est pas de la coquetterie d'URL.
    path: 'retrait/:token',
    canActivate: [permissionGuard('handover_counter:write')],
    title: 'Retrait — LFC B2B admin',
    loadComponent: () => import('./retrait/retrait-page/retrait-page').then((m) => m.PickupPage),
  },
  // ORDRE ② — après `comptes-clients/:id/nouvelle-commande` ci-dessus. La fiche
  // n'a pas d'enfant `nouvelle-commande` ; si elle passait devant, Angular
  // s'engagerait dessus, échouerait sur l'enfant manquant, et ne reviendrait
  // pas en arrière.
  ...ficheClientRoutes,
  ...adminRoutes,
  ...reglagesRoutes,
  {
    // Les AUDIENCES de la clientèle (plan-audiences.md, A1, 2026-10-18) — la
    // deuxième vue d'Analytics, sous le même droit que la croissance : des
    // chiffres agrégés, lus pour comprendre. Déclarée AVANT `analytics`, qui
    // n'a pas d'enfant : la croissance garde son adresse, et c'est le rail
    // qui en fait une section.
    path: 'analytics/audiences',
    canActivate: [permissionGuard('b2b_growth:read')],
    title: 'Audiences — LFC B2B admin',
    loadComponent: () =>
      import('./analytics/audiences/audiences-page/audiences-page').then((m) => m.AudiencesPage),
  },
  {
    // LES COMMANDES À RÉGLER EN BOUTIQUE
    // (`commande-particulier-reglee-en-boutique.md`, § 4.2) — un suivi À
    // PART du CA web, sous le même droit. Déclarée avant `analytics`.
    path: 'analytics/a-regler-en-boutique',
    canActivate: [permissionGuard('b2b_growth:read')],
    title: 'À régler en boutique — LFC B2B admin',
    loadComponent: () =>
      import('./analytics/a-regler-en-boutique/shop-till-orders-page/shop-till-orders-page').then(
        (m) => m.ShopTillOrdersPage,
      ),
  },
  {
    // LE SUR MESURE (plan-sur-mesure-partout.md, lot R, 2026-10-30) — la
    // troisième vue d'Analytics, sous le même droit : des ventes lues pour
    // comprendre. Déclarée avant `analytics`, comme les audiences.
    path: 'analytics/sur-mesure',
    canActivate: [permissionGuard('b2b_growth:read')],
    title: 'Sur mesure — LFC B2B admin',
    loadComponent: () =>
      import('./analytics/sur-mesure/made-to-order-page/made-to-order-page').then(
        (m) => m.MadeToOrderPage,
      ),
  },
  {
    // ANALYTICS — le module qui lit ce que le parc raconte.
    //
    // La croissance en est la première vue, sortie de Commercial : elle y était
    // rangée avec le travail du commercial (son cockpit, ses prospects, son
    // calendrier), alors qu'elle ne se consulte pas pour agir sur un dossier
    // mais pour comprendre un mouvement. Deux gestes différents, deux endroits.
    //
    // Une section à part et non une page : ce qui viendra ensuite — cohortes,
    // marges, saisonnalité — sont des VUES de la même question, et elles
    // demanderont des onglets plutôt qu'une entrée de rail chacune.
    // PLAT tant qu'il n'y a qu'une vue. Un shell à onglets pour un seul onglet
    // serait une coquille : il deviendra une section — comme Commercial —
    // quand la deuxième vue arrivera (cohortes, marges, saisonnalité), et pas
    // avant. Généraliser au SECOND usage, ici comme ailleurs.
    path: 'analytics',
    canActivate: [permissionGuard('b2b_growth:read')],
    title: 'Analytics — LFC B2B admin',
    loadComponent: () =>
      import('./analytics/croissance/croissance-page').then((m) => m.CroissancePage),
  },
  {
    // L'EXPORT DES VENTES — les clés de lecture que le script de la Direction
    // présente (plan-export-des-ventes.md, § 6.1). Son droit à lui, `exports`,
    // celui que le serveur oppose (`@AdminSurface("exports")`).
    path: 'export-des-ventes',
    canActivate: [permissionGuard('exports:read')],
    title: 'Export des ventes — LFC B2B admin',
    loadComponent: () =>
      import('./export-des-ventes/export-keys-page/export-keys-page').then((m) => m.ExportKeysPage),
  },
  ...pimRoutes,
  ...b2bRoutes,
  ...comptabiliteRoutes,
  ...financeRoutes,

  {
    // LA DOCUMENTATION — au pied du menu, avec les Réglages : on ne l'ouvre pas
    // pour travailler, on l'ouvre pour comprendre puis on repart. Elle était un
    // onglet du PIM, ce qui la réservait à qui a `catalog:read` et la noyait
    // parmi des écrans de travail. Sans garde : c'est de la prose sur le
    // fonctionnement du catalogue, pas une donnée.
    path: 'documentation',
    title: 'Documentation — LFC B2B admin',
    loadComponent: () =>
      import('./documentation/documentation-page').then((m) => m.DocumentationPage),
    // Chaque section a son URL. Elles étaient sept panneaux sur la même adresse,
    // ce qui interdisait d'envoyer un lien vers une explication — le geste le
    // plus courant qu'on fait avec de la documentation.
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'parametrage-general' },
      {
        // Venue des Réglages le 2026-10-10 (Hugo) : elle explique comment un
        // prix se fabrique, elle ne règle rien.
        path: 'facturation',
        title: 'Facturation — LFC B2B admin',
        loadComponent: () =>
          import('./reglages/facturation/reglages-facturation-page').then(
            (m) => m.ReglagesFacturationPage,
          ),
      },
      {
        // EN PREMIER, et c'est le sens de lecture : rien du référentiel ne se
        // comprend sans le contexte de vente et le point de vente, qui viennent
        // eux-mêmes de la loi et non d'un choix produit.
        path: 'parametrage-general',
        title: 'Paramétrage général — LFC B2B admin',
        loadComponent: () =>
          import('./documentation/pim/general-settings-page/general-settings-page').then(
            (m) => m.DocGeneralSettingsPage,
          ),
      },
      {
        // Juste après le paramétrage général, et pour la même raison d'ordre :
        // une fiche produit ne cite que du vocabulaire déjà écrit.
        path: 'parametrage-produit',
        title: 'Paramétrage produit — LFC B2B admin',
        loadComponent: () =>
          import('./documentation/pim/product-settings-page/product-settings-page').then(
            (m) => m.DocProductSettingsPage,
          ),
      },
      {
        // Après le paramétrage produit : une fiche ne fait que citer un
        // vocabulaire écrit ailleurs, et l'expliquer avant obligerait à renvoyer
        // à chaque paragraphe vers des référentiels pas encore lus.
        path: 'remplir-une-fiche-produit',
        title: 'Remplir une fiche produit — LFC B2B admin',
        loadComponent: () =>
          import('./documentation/pim/product-sheet-page/product-sheet-page').then(
            (m) => m.DocProductSheetPage,
          ),
      },
      {
        path: 'vue-d-ensemble',
        title: 'Vue d’ensemble — LFC B2B admin',
        loadComponent: () =>
          import('./documentation/pim/overview-page/overview-page').then((m) => m.DocOverviewPage),
      },
      {
        path: 'briques',
        title: 'Les briques — LFC B2B admin',
        loadComponent: () =>
          import('./documentation/pim/bricks-page/bricks-page').then((m) => m.DocBricksPage),
      },
      {
        path: 'segmentation-web',
        title: 'Segmentation web — LFC B2B admin',
        loadComponent: () =>
          import('./documentation/pim/web-segmentation-page/web-segmentation-page').then(
            (m) => m.DocWebSegmentationPage,
          ),
      },
      {
        // Pour le personnel qui alimente le fonds (Hugo, 2026-10-11) ; la page
        // médiathèque y renvoie depuis son en-tête.
        path: 'mediatheque',
        title: 'Médiathèque — LFC B2B admin',
        loadComponent: () =>
          import('./documentation/media-library-page/media-library-page').then(
            (m) => m.DocMediaLibraryPage,
          ),
      },
      {
        // Pour l'agence du site vitrine (Hugo, 2026-10-18) : Hugo l'imprime en
        // PDF et l'envoie. L'écran des abonnés y renvoie depuis son en-tête.
        path: 'webhook-vitrine',
        title: 'Webhook vitrine — guide de l’agence — LFC B2B admin',
        loadComponent: () =>
          import('./documentation/vitrine-guide-page/vitrine-guide-page').then(
            (m) => m.DocVitrineGuidePage,
          ),
      },
    ],
  },
  // LE COURSIER (2026-10-03) : la page du livreur, espace de PREMIER niveau,
  // sans rail secondaire — il n'a qu'une vue, et son chargement en est la
  // suite. Sous son seul droit ; c'est aussi son atterrissage (`LANDINGS`).
  {
    path: 'coursier',
    canActivate: [permissionGuard('delivery_driving:read')],
    title: 'Coursier — LFC B2B admin',
    // Un livreur en tournée ne voit pas son écran repartir de zéro : bandeau.
    data: { newVersion: NEW_VERSION_BANNER },
    loadComponent: () =>
      import('./livraison/my-round-page/my-round-page').then((m) => m.MyRoundPage),
  },
  // « MES DONNÉES » (2026-10-06, `documentation/legal/rgpd-livreur.md` §7) : le
  // texte d'information du livreur, à relire — sous le même droit que la page.
  {
    path: 'coursier/mes-donnees',
    canActivate: [permissionGuard('delivery_driving:read')],
    title: 'Mes données — LFC B2B admin',
    // Un livreur en tournée ne voit pas son écran repartir de zéro : bandeau.
    data: { newVersion: NEW_VERSION_BANNER },
    loadComponent: () =>
      import('./livraison/driver-notice-page/driver-notice-page').then((m) => m.DriverNoticePage),
  },
  // LE COLISAGE (2026-10-04, `documentation/colisage/colisage.md`,
  // P0) : un poste de PREMIER niveau, comme le Coursier — ses données restent
  // au fournil, mais le geste n'en est pas une vue. Le même composant que
  // `colisage/:reference` : le poste ouvert sur la liste plutôt que sur une
  // commande. Le chemin exact ne masque pas la route du QR, qui exige un segment.
  {
    path: 'colisage',
    pathMatch: 'full',
    canActivate: [permissionGuard('production_packing:read')],
    title: 'Colisage — LFC B2B admin',
    loadComponent: () => import('./production/colisage/colisage').then((m) => m.Colisage),
  },
  // PROD MANAGER (Hugo, 2026-10-10) : le prévisionnel sort de l'Exploitation
  // pour une entrée de premier niveau, juste au-dessus du Fournil — on regarde
  // ce qui tombe avant de lancer la fournée. L'ancienne adresse redirige.
  {
    // Un ESPACE depuis le lot R3d (2026-10-21, Hugo : « comme le comptoir ») :
    // deux onglets, une route chacun, sous son propre droit. La coquille n'est
    // pas gardée — « Réassorts » s'ouvre aussi à la seule fournée.
    path: 'prod-manager',
    loadComponent: () =>
      import('./production/prod-manager/prod-manager-workspace-page').then(
        (m) => m.ProdManagerWorkspacePage,
      ),
    children: [
      // Le premier onglet PERMIS, dans l'ordre de `PROD_MANAGER_VIEWS`.
      { path: '', pathMatch: 'full', redirectTo: prodManagerLanding },
      {
        path: 'previsionnel',
        canActivate: [permissionGuard('production_plan:read')],
        title: 'Prod manager — LFC B2B admin',
        loadComponent: () =>
          import('./production/previsionnel/previsionnel-page').then((m) => m.PrevisionnelPage),
      },
      {
        // L'ancien écran « Réassorts à produire » (lot R1), en table : la
        // fournée OU le prévisionnel, le droit de sa route serveur.
        path: 'reassorts',
        canActivate: [permissionGuard('production_resupply:read'), RESUPPLY_PROD_MANAGER],
        title: 'Réassorts — Prod manager — LFC B2B admin',
        loadComponent: () =>
          import('./production/reassorts-a-produire/resupply-production-tab/resupply-production-tab').then(
            (m) => m.ResupplyProductionTab,
          ),
      },
      {
        // Composer un réassort du fournil, sur sa propre page (Hugo,
        // 2026-10-28) : neuf, ou un brouillon repris par son id.
        path: 'reassorts/nouveau',
        canActivate: [permissionGuard('production_resupply:write'), RESUPPLY_PROD_MANAGER],
        title: 'Nouveau réassort — Prod manager — LFC B2B admin',
        loadComponent: () =>
          import('./production/reassorts-a-produire/bakehouse-resupply-page/bakehouse-resupply-page').then(
            (m) => m.BakehouseResupplyPage,
          ),
      },
      {
        // Les postes vivent aux Réglages (Hugo, 2026-11-17) ; l'ancienne
        // adresse y mène, `?filtre=` compris (le routeur garde la requête).
        path: 'postes',
        redirectTo: '/reglages/production/postes',
      },
      {
        path: 'reassorts/brouillon/:draftId',
        canActivate: [permissionGuard('production_resupply:write'), RESUPPLY_PROD_MANAGER],
        title: 'Brouillon de réassort — Prod manager — LFC B2B admin',
        loadComponent: () =>
          import('./production/reassorts-a-produire/bakehouse-resupply-page/bakehouse-resupply-page').then(
            (m) => m.BakehouseResupplyPage,
          ),
      },
    ],
  },
  // TOUR MANAGER : l'organisation des tournées, entrée de premier niveau sous
  // Prod manager. Deux onglets : les tournées (le dossier du jour s'ouvre depuis
  // le bandeau ; les favoris y mènent, `?jour=` compris) et le carnet des
  // adresses de livraison (Hugo, 2026-11-24).
  {
    path: 'tour-manager',
    loadComponent: () =>
      import('./livraison/tour-manager/tour-manager-workspace-page').then(
        (m) => m.TourManagerWorkspacePage,
      ),
    children: [
      { path: '', pathMatch: 'full', redirectTo: toRoundsTab },
      {
        path: 'tournees',
        canActivate: [permissionGuard('delivery_rounds:read')],
        title: 'Tour manager — LFC B2B admin',
        loadComponent: () =>
          import('./livraison/rounds-page/rounds-page').then((m) => m.RoundsPage),
      },
      {
        path: 'adresses',
        canActivate: [permissionGuard('delivery_rounds:read')],
        title: 'Adresses — LFC B2B admin',
        loadComponent: () =>
          import('./livraison/address-book-page/address-book-page').then((m) => m.AddressBookPage),
      },
    ],
  },
  // LE FOURNIL (2026-10-06) : la fournée du jour sort de la Production pour
  // devenir un poste de premier niveau, comme le Colisage — la fiche d'atelier
  // se prend dans le fournil, sur un téléphone, pas depuis un rail d'espace.
  // Le titre d'écran reste « Fournée du jour » : c'est ce qu'il montre.
  {
    path: 'fournil',
    canActivate: [permissionGuard('production_worksheet:read')],
    title: 'Fournée du jour — LFC B2B admin',
    loadComponent: () =>
      import('./production/fiche-atelier/fiche-atelier-page/fiche-atelier-page').then(
        (m) => m.FicheAtelier,
      ),
  },
  // CHARGER MA TOURNÉE : le chargement du livreur a sa propre adresse, sous
  // le même droit — un rechargement le rouvre.
  {
    path: 'coursier/:roundId/chargement',
    canActivate: [permissionGuard('delivery_driving:read')],
    title: 'Charger ma tournée — LFC B2B admin',
    // Un livreur en tournée ne voit pas son écran repartir de zéro : bandeau.
    data: { newVersion: NEW_VERSION_BANNER },
    loadComponent: () =>
      import('./livraison/my-round-loading/my-round-loading').then((m) => m.MyRoundLoading),
  },
  {
    // LA LIVRAISON est un ESPACE (plan-preparation-de-tournee.md, lot 2). La
    // coquille ne porte AUCUN garde : chaque vue relève de son propre droit, et
    // un garde commun fermerait la flotte à qui ne lit que la feuille de route
    // — ou l'inverse. Le garde est donc sur chaque enfant.
    path: 'livraison',
    loadComponent: () =>
      import('./livraison/livraison-workspace/livraison-workspace-page').then(
        (m) => m.LivraisonWorkspacePage,
      ),
    children: [
      // LA FEUILLE DE ROUTE est retirée (Hugo, 2026-10-26) : `/livraison`
      // mène aux tournées de Tour manager, `?jour=` compris.
      { path: '', pathMatch: 'full', redirectTo: toRoundsTab },
      // `/livraison` est l'entrée de l'espace (le fil d'Ariane du chargement y
      // pointe) ; `/livraison/tournees` est le lien que la cloche écrit encore
      // (`delivery/application/*-bell.ts`, vérifié le 2026-11-01), `?jour=`
      // compris — gardé par la fonction `toRoundsTab`.
      { path: 'tournees', pathMatch: 'full', redirectTo: toRoundsTab },
      // « NON REMIS » (a-la-porte.md, AP-D7) : une LECTURE, sous le droit
      // des tournées — c'est leur suite, et elle ne débloque rien.
      {
        path: 'non-remis',
        canActivate: [permissionGuard('delivery_rounds:read')],
        title: 'Non remis — LFC B2B admin',
        loadComponent: () =>
          import('./livraison/undelivered-page/undelivered-page').then((m) => m.UndeliveredPage),
      },
      // « À DÉCIDER » (a-la-porte.md, B3) : la réponse du COMMERCIAL à un
      // problème à la porte, sous son droit : la page s'ouvre en lecture et
      // n'offre les réponses qu'en écriture (2026-10-07, audit Q5 ;
      // `b2b_companies:write` jusqu'au 2026-10-02) — la cible du lien de la notification « arrêt à décider ».
      {
        path: 'a-decider',
        canActivate: [permissionGuard('delivery_decisions:read')],
        title: 'À décider — LFC B2B admin',
        loadComponent: () =>
          import('./livraison/decisions-page/decisions-page').then((m) => m.DecisionsPage),
      },
      // « CARNET À CORRIGER » (gps-y-aller-et-position.md, §6) : sous
      // `delivery_rounds:write`, LECTURE COMPRISE — la liste est tirée des
      // positions des livreurs, et seul qui organise les tournées la voit.
      {
        path: 'carnet-a-corriger',
        canActivate: [permissionGuard('delivery_rounds:write')],
        title: 'Carnet à corriger — LFC B2B admin',
        loadComponent: () =>
          import('./livraison/address-suggestions-page/address-suggestions-page').then(
            (m) => m.AddressSuggestionsPage,
          ),
      },
      // LE SIMULATEUR (lot 9, L9-C1) : une LECTURE, sous le même droit que
      // « Proposer » au lot 7 — rien n'est écrit.
      {
        path: 'simulateur',
        canActivate: [permissionGuard('delivery_rounds:read')],
        title: 'Simulateur de tournée — LFC B2B admin',
        loadComponent: () =>
          import('./livraison/simulator-page/simulator-page').then((m) => m.SimulatorPage),
      },
      // L'ASSISTANT D'ACHAT (plan-geometrie-du-plancher.md, G3) : une LECTURE,
      // sous le droit du simulateur (G-D3 : « pas de droit neuf »).
      {
        path: 'assistant-achat',
        canActivate: [permissionGuard('delivery_rounds:read')],
        title: 'Assistant d’achat — LFC B2B admin',
        loadComponent: () =>
          import('./livraison/purchase-assistant-page/purchase-assistant-page').then(
            (m) => m.PurchaseAssistantPage,
          ),
      },
      // LE CHARGEMENT (lot 4) : tout se LIT sous `delivery_loading:read` —
      // ouvrir un sac, une tournée, les étiquettes n'écrit rien (L4-C13, L4-C16).
      // Charger, décharger, partir, déclarer : des gestes, que chaque écran ne
      // montre qu'avec `delivery_loading:write`, et que le serveur refuse sans.
      {
        path: 'chargement',
        canActivate: [permissionGuard('delivery_loading:read')],
        title: 'Chargement — LFC B2B admin',
        loadComponent: () =>
          import('./livraison/loading-page/loading-page').then((m) => m.LoadingPage),
      },
      {
        path: 'chargement/:roundId',
        canActivate: [permissionGuard('delivery_loading:read')],
        title: 'Chargement d’une tournée — LFC B2B admin',
        loadComponent: () =>
          import('./livraison/loading-round-page/loading-round-page').then(
            (m) => m.LoadingRoundPage,
          ),
      },
      {
        // L'adresse qu'encode le QR d'un bac (ou d'une moitié) : un appareil
        // photo natif l'ouvre. `sac/:bagId` n'existe plus (lot 4 bis, v2-6 :
        // le lot 4 n'a jamais été servi, le renommage est franc).
        //
        // La fiche se LIT sous le colisage OU le chargement, en lecture
        // (2026-10-02) — le même `@RequireAnyPermission` que son `GET`
        // serveur. Annuler un bac reste une écriture, côté serveur.
        path: 'bac/:binId',
        canActivate: [anyPermissionGuard('production_packing:read', 'delivery_loading:read')],
        title: 'Bac — LFC B2B admin',
        loadComponent: () => import('./livraison/bin-page/bin-page').then((m) => m.BinPage),
      },
      // Les ÉTIQUETTES des bacs (`etiquettes/:orderId`, `etiquettes/transfert/
      // :transferId`) ne sont plus des pages depuis le 2026-10-25 : le serveur
      // les rend en PDF A6, que le colisage et le chargement ouvrent dans un
      // onglet (`shared/label-printer/`). Celles des sacs non plus.
    ],
  },
  {
    // L'APP MOBILE — il n'y en a pas à télécharger : c'est cette adresse-ci,
    // ajoutée à l'écran d'accueil. Sans garde, comme la documentation : la page
    // ne montre qu'un QR de sa propre origine et le mode d'emploi.
    path: 'app-mobile',
    title: 'Obtenir l’app mobile — LFC B2B admin',
    loadComponent: () =>
      import('./app-mobile/app-mobile-page/app-mobile-page').then((m) => m.AppMobilePage),
  },
  {
    // LA SUPERVISION DU JOUR — une VUE, pas un espace de travail : elle regarde
    // la production, le colisage et le retrait sans rien y faire. D'où le
    // premier niveau, hors de Production et de Comptoir, et un droit à elle
    // (`documentation/supervision/architecture-supervision-du-jour.md`, Front).
    path: 'supervision',
    canActivate: [permissionGuard('b2b_supervision:read')],
    title: 'Supervision du jour — LFC B2B admin',
    loadComponent: () =>
      import('./supervision/supervision-page/supervision-page').then((m) => m.SupervisionPage),
  },
  {
    // LA SAISIE D'UNE COMMANDE — une page à part, hors de tout espace (décidé
    // par Hugo le 2026-11-21). Ouverte depuis la liste des commandes ou le
    // comptoir, elle note l'origine dans l'adresse (`?retour=`) et y ramène une
    // fois la commande passée (`order-entry-return.ts`). Le comptoir s'y
    // reconnaît au point de retrait qu'il passe (`order-entry-origin.ts`).
    // Chaque écran porte ses gardes : la table des droits les lit sur l'écran.
    path: 'nouvelle-commande',
    children: [
      {
        // Deux cartes, pro et particulier, AVANT `:id`, qui lirait sinon `pro`
        // ou `particulier` comme un identifiant de société.
        path: '',
        pathMatch: 'full',
        canActivate: COUNTER_ORDER_GUARDS,
        title: 'Nouvelle commande — LFC B2B admin',
        loadComponent: () =>
          import('./comptoir/order-kind-choice-page/order-kind-choice-page').then(
            (m) => m.OrderKindChoicePage,
          ),
      },
      {
        path: 'pro',
        canActivate: COUNTER_ORDER_GUARDS,
        title: 'Nouvelle commande pro — LFC B2B admin',
        loadComponent: () =>
          import('./comptoir/nouvelle-commande-pro/nouvelle-commande-pro-page').then(
            (m) => m.NouvelleCommandeProPage,
          ),
      },
      {
        path: 'particulier',
        canActivate: COUNTER_ORDER_GUARDS,
        title: 'Nouvelle commande particulier — LFC B2B admin',
        loadComponent: () =>
          import('./comptoir/particular-order-page/particular-order-page').then(
            (m) => m.ParticularOrderPage,
          ),
      },
      {
        // La saisie d'un compte, pour toute l'équipe qui passe commande : le
        // comptoir s'y reconnaît à son point (`order-entry-origin.ts`), et le
        // client se lit par la fiche ou par le comptoir, selon les droits.
        path: ':id',
        canActivate: [
          permissionGuard('b2b_place_order:write'),
          anyPermissionGuard('b2b_companies:read', 'b2b_counter:read'),
        ],
        title: 'Nouvelle commande pro — LFC B2B admin',
        loadComponent: () =>
          import('./commandes/nouvelle-commande/nouvelle-commande-page').then(
            (m) => m.NouvelleCommandePage,
          ),
      },
    ],
  },
  {
    // LE COMPTOIR — un ESPACE de travail : ce qui se fait quand le client est
    // devant nous. Rendre une commande (la file de retrait) et en prendre une
    // pour un pro (recherche du compte, puis l'écran de saisie du Commercial).
    //
    // La coquille n'est PAS gardée depuis le 2026-10-01, comme la Livraison :
    // ses deux gestes relèvent de deux droits (`handover_counter`,
    // `b2b_place_order`), et un garde commun fermerait l'un à qui ne tient que
    // l'autre. Chaque vue porte le sien — un favori atterrit sur une vue.
    path: 'comptoir',
    // L'espace se nomme dans le fil d'en-tête (« LFC PRO / COMPTOIR ») : il
    // n'a pas de rail qui le ferait (Hugo, 2026-11-28).
    data: { [HEADER_SECTION]: 'Comptoir' },
    loadComponent: () =>
      import('./comptoir/comptoir-workspace/comptoir-workspace-page').then(
        (m) => m.ComptoirWorkspacePage,
      ),
    children: [
      // Le premier onglet PERMIS, dans l'ordre de `COMPTOIR_VIEWS` (2026-10-12).
      { path: '', pathMatch: 'full', redirectTo: comptoirLanding },
      {
        path: 'retrait',
        canActivate: [permissionGuard('handover_counter:read')],
        title: 'Retrait commande — LFC B2B admin',
        loadComponent: () =>
          import('./handover-shop/handover-shop-page/handover-shop-page').then(
            (m) => m.HandoverShopPage,
          ),
      },
      {
        // « Nouvelle commande » : la saisie est une page à part,
        // `/nouvelle-commande` (décidé par Hugo le 2026-11-21). L'onglet passe
        // par ce relais, monté DANS le comptoir pour lire son point de retrait
        // ouvert, qu'il remet dans l'adresse avec l'origine.
        path: 'nouvelle-commande',
        pathMatch: 'full',
        canActivate: COUNTER_ORDER_GUARDS,
        loadComponent: () =>
          import('./comptoir/order-entry-relay/order-entry-relay').then((m) => m.OrderEntryRelay),
      },
      {
        // Les anciennes adresses de la saisie, sous le comptoir : un favori
        // atterrit sur la page à part, son retour pointant le comptoir.
        path: 'nouvelle-commande/:rest',
        redirectTo: ({ params }) =>
          inject(Router).createUrlTree(['/nouvelle-commande', params['rest'] ?? ''], {
            queryParams: orderEntryParams('/comptoir'),
          }),
      },
      {
        // LES MODÈLES DE RÉASSORT — la bibliothèque d'un point (plan
        // `reassort-boutiques/commander.md § 6`, § 6). Lire sous
        // `resupply_templates:read` ; composer sous l'écriture.
        path: 'modeles-reassort',
        canActivate: [permissionGuard('resupply_templates:read'), RESUPPLY_COMPTOIR],
        title: 'Modèles de réassort — LFC B2B admin',
        loadComponent: () =>
          import('./comptoir/resupply-templates/resupply-templates-page/resupply-templates-page').then(
            (m) => m.ResupplyTemplatesPage,
          ),
      },
      {
        path: 'modeles-reassort/:siteId/nouveau',
        canActivate: [permissionGuard('resupply_templates:write'), RESUPPLY_COMPTOIR],
        title: 'Nouveau modèle de réassort — LFC B2B admin',
        loadComponent: () =>
          import('./comptoir/resupply-templates/resupply-template-page/resupply-template-page').then(
            (m) => m.ResupplyTemplatePage,
          ),
      },
      {
        path: 'modeles-reassort/:siteId/:templateId',
        canActivate: [permissionGuard('resupply_templates:write'), RESUPPLY_COMPTOIR],
        title: 'Modèle de réassort — LFC B2B admin',
        loadComponent: () =>
          import('./comptoir/resupply-templates/resupply-template-page/resupply-template-page').then(
            (m) => m.ResupplyTemplatePage,
          ),
      },
      {
        // LE RÉASSORT — la réception du jour et le stock estimé (2026-10-21,
        // jour-meme-sur-stock.md J1). Le droit du retrait : le comptoir
        // déclare le stock (Q1, Hugo) ; les routes serveur le tiennent aussi.
        path: 'reassort',
        canActivate: [permissionGuard('handover_counter:read'), RESUPPLY_COMPTOIR],
        title: 'Réassort boutique — LFC B2B admin',
        loadComponent: () =>
          import('./comptoir/reassort-boutique-page/reassort-boutique-page').then(
            (m) => m.ReassortBoutiquePage,
          ),
      },
    ],
  },
  {
    // LA PRODUCTION — un ESPACE de travail, et non plus une page. Deux vues, et
    // ce sont deux questions : la journée dit ce qu'on fabrique maintenant, le
    // prévisionnel dit quand ça tombe. La coquille ne dessine rien ; elle
    // publie le rail secondaire, et chaque vue garde son propre sommet.
    //
    // La coquille n'est PAS gardée depuis le 2026-10-01 (`documentation/livraisons/droits/plan-droits-par-geste.md`,
    // DG-D1), comme la Livraison : le plan du soir, la fiche d'atelier et le
    // colisage sont trois droits, et un garde commun fermerait une vue à qui
    // ne tient que l'autre. Chaque vue porte le sien — une URL tapée ou un
    // favori de poste de labo atterrit toujours sur une vue gardée.
    path: 'production',
    loadComponent: () =>
      import('./production/production-workspace/production-workspace-page').then(
        (m) => m.ProductionWorkspacePage,
      ),
    children: [
      // `/production` reste une adresse valide. Elle menait à la fournée ; la
      // fournée est partie au Fournil (2026-10-06), et l'entrée Production
      // ouvre désormais sa première vue. Qui ne tient que la fiche d'atelier
      // est renvoyé par le garde vers son atterrissage, `/fournil`.
      // Depuis le 2026-10-10, la première vue est partie en Prod manager.
      { path: '', pathMatch: 'full', redirectTo: '/prod-manager' },
      // Devenu « Prod manager », au premier niveau (2026-10-10). Gardée : la
      // cloche du plan arrêté écrit encore ce lien (`production/application/
      // services/plan-arrest-bell.ts`, vérifié le 2026-11-01).
      { path: 'previsionnel', pathMatch: 'full', redirectTo: '/prod-manager/previsionnel' },
    ],
  },
  ...commercialRoutes,
  // 🔴 **VIDE dans un build de production.** `dev-tools.ts` n'y déclare aucune
  // route, donc l'écran de rechargement du jeu de données n'est atteignable
  // depuis aucun point d'entrée — il n'est pas émis dans le bundle. Ce n'est pas
  // une route cachée derrière un drapeau : c'est une route qui n'existe pas.
  ...DEV_TOOLS_ROUTES,
];
