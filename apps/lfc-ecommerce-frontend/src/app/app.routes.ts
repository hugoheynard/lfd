import type { Route, Routes } from '@angular/router';

import { authenticatedGuard } from './auth/authenticated.guard';
import { DEV_BYPASS_AUTH } from './auth/dev-flags';
import {
  companyWorkspaceGuard,
  personalWorkspaceGuard,
  workspaceHomeGuard,
} from './client/client-workspace.guard';
import { ClientShell } from './client/shell/client-shell';
import { pageTitle } from './client/client-title.strategy';
import { PRODUCT_SEGMENT } from '@lfd/shop-contracts/product-path';
import { PIECE_SKU_PARAM } from './client/shop/piece-route';
import { noProVisitGuard } from './client/shop/pro-visit.guard';
import { settleGuard } from './client/commande/reglement-page/settle.guard';
import { FEATURE_DASHBOARD, FEATURE_PRO_SPACE } from './feature-flags';
import { plannerOpenGuard } from './client/planner/planner-open.guard';

/**
 * Accueil `/` : le tableau de bord quand son feature flag est actif, sinon une
 * simple redirection vers Boutique (le dashboard reste alors inaccessible en
 * direct — masqué, pas seulement retiré du menu).
 */
const homeRoute: Route = FEATURE_DASHBOARD
  ? {
      path: '',
      pathMatch: 'full',
      title: 'Tableau de bord — La Folie Coffee B2B',
      canActivate: [authenticatedGuard],
      loadComponent: () => import('./legacy/dashboard/dashboard-page').then((m) => m.DashboardPage),
    }
  : { path: '', pathMatch: 'full', redirectTo: 'boutique' };

/**
 * L'espace PRO hérité, derrière son drapeau.
 *
 * Les composants restent dans le dépôt et continuent de compiler ; ce sont leurs
 * ADRESSES qui disparaissent. Une route absente n'est pas une route protégée :
 * ce qui garde les données, c'est le garde d'authentification et le mur de la
 * société côté API — ici on ne fait que borner la navigation le temps de montrer
 * l'app cliente.
 */
const proRoutes: Routes = FEATURE_PRO_SPACE
  ? [
      // 🔴 `boutique`, `panier`, `mes-paniers` et `mes-paniers/:id` sont parties
      // avec le panier hérité, le 2026-09-06. L'app cliente porte sa boutique et
      // son panier ; garder les deux, c'était garder deux vérités sur le même
      // client. Ce qui reste ici — commandes, entreprises, réglages — ne dépend
      // pas du panier et n'a pas encore d'équivalent client.
      //
      // ⚠️ **« Mes paniers » n'existe nulle part ailleurs.** Le panier
      // enregistré, nommé, réutilisable, est la seule fonctionnalité que cette
      // suppression retire du produit — cf. le commit.
      homeRoute,
      // 🔴 `commandes` est partie le 2026-09-07 avec ses données de
      // DÉMONSTRATION. Elle listait des commandes fabriquées par
      // `buildDemoOrders`, des relevés mensuels dont le règlement ne changeait
      // qu'une couleur, et des changements de régime inventés — sous un en-tête
      // La Folie Coffee. La liste réelle est `/mes-commandes`, servie par
      // l'API. Le DÉTAIL ci-dessous reste : il lit le serveur. Le règlement se
      // fait sur `/reglement/:id`.
      {
        path: 'commandes/:id',
        title: 'Commande — La Folie Coffee B2B',
        canActivate: [authenticatedGuard],
        loadComponent: () =>
          import('./legacy/commandes/commande-page/commande-page').then((m) => m.CommandePage),
      },
      {
        path: 'entreprises',
        title: 'Mes entreprises — La Folie Coffee B2B',
        canActivate: [authenticatedGuard],
        loadComponent: () =>
          import('./legacy/entreprises/entreprises-page/entreprises-page').then(
            (m) => m.EntreprisesPage,
          ),
      },
      {
        // « Mon profil » a été scindée : la personne est passée dans Réglages, les
        // sociétés dans « Mes entreprises ». La redirection garde les liens et
        // signets existants valides.
        path: 'profil',
        redirectTo: 'entreprises',
        pathMatch: 'full',
      },
      {
        path: 'reglages',
        title: 'Réglages — La Folie Coffee B2B',
        canActivate: [authenticatedGuard],
        loadComponent: () => import('./legacy/reglages/reglages-page').then((m) => m.ReglagesPage),
      },
    ]
  : [];

export const routes: Routes = [
  {
    // Seule route publique : la connexion. Toutes les autres passent le guard.
    path: 'login',
    title: 'Connexion — La Folie Coffee B2B',
    loadComponent: () => import('./login/login-page').then((m) => m.LoginPage),
  },
  // L'ÉCRAN D'AUTH0 SIMULÉ, en dev seulement. `DEV_BYPASS_AUTH` vaut `false` au
  // build de production : la condition se plie, et la route comme son chunk
  // disparaissent du bundle. Hors du shell, comme le vrai écran d'Auth0.
  ...(DEV_BYPASS_AUTH
    ? [
        {
          path: 'dev/inscription-auth0',
          title: 'Auth0 (simulé) — La Folie Coffee',
          loadComponent: () =>
            import('./auth/dev-auth0-signup-page/dev-auth0-signup-page').then(
              (m) => m.DevAuth0SignupPage,
            ),
        },
      ]
    : []),
  {
    // Refonte de l'app CLIENT (handoff design). Route PARENTE : le shell client
    // (barre de marque bleue, pas de rail) enveloppe ses écrans, exactement
    // comme le shell pro enveloppe les siens. Si aucun enfant ne correspond, le
    // routeur revient en arrière et essaie les routes pro qui suivent.
    path: '',
    component: ClientShell,
    // ⚠️ Chaque enfant dit ce que la BOUTIQUE doit permettre pour s'ouvrir
    // (`le-profil-et-l-ouverture-de-compte-pro.md`, « La porte pro »). Sans garde : joignable à tous
    // les niveaux — l'entrée, le dossier, et les commandes EXISTANTES (suivi,
    // QR, règlement, confirmation), que le serveur ne ferme pas non plus. Les
    // anciennes adresses en fin de liste n'ont pas de garde à elles : une
    // redirection passe par la garde de sa cible.
    children: [
      {
        // LA RACINE : qui arrive sur le site tombe ici. Une redirection plutôt
        // qu'un doublon de route — l'écran garde une adresse à lui, qu'on peut
        // partager, et `/` ne devient pas un second nom pour la même chose.
        path: '',
        pathMatch: 'full',
        redirectTo: 'bienvenue',
      },
      {
        // 🔴 BIENVENUE A CHANGÉ DE SENS le 2026-09-16 (Hugo). L'adresse portait
        // l'INSCRIPTION — trois champs, une connexion, un rappel commercial ;
        // elle porte désormais l'ACCUEIL PUBLIC, ce que voit un visiteur qui
        // arrive sans compte.
        //
        // Le mot dit enfin ce qu'il désigne : on n'accueille pas quelqu'un en
        // lui tendant un formulaire. L'inscription, elle, a pris le nom de ce
        // qu'elle fait — `/inscription`, juste dessous.
        //
        // ⚠️ Ce qui se paie : un lien déjà distribué vers `/bienvenue` ouvre
        // maintenant autre chose. C'est assumé, et c'est la raison pour
        // laquelle `/inscription` est une route À PART et non une redirection
        // depuis ici — sans quoi les deux sens du mot coexisteraient sans que
        // rien ne les départage.
        path: 'bienvenue',
        data: pageTitle('welcome'),
        loadComponent: () =>
          import('./client/accueil-public/accueil-public').then((m) => m.AccueilPublic),
      },
      {
        // L'INSCRIPTION : trois champs, connexion par lien e-mail, rappel
        // commercial. Elle vivait sur `/bienvenue` et n'a pas changé d'un
        // caractère — seule son adresse dit maintenant ce qu'elle fait.
        // Maquette : rien ne part sur le réseau, et `/login` (Auth0) reste la
        // porte réelle en attendant.
        path: 'inscription',
        data: pageTitle('registration'),
        loadComponent: () => import('./login/accueil-page/accueil-page').then((m) => m.AccueilPage),
      },
      {
        // L'ACCUEIL PRO PUBLIC (Hugo, 2026-10-19) : la page vers laquelle
        // l'agence web envoie un professionnel non connecté — le pendant de
        // `/bienvenue`. Sans garde, et sans rien lire du compte.
        //
        // `/pro` EXACT : la passerelle le libère depuis le 2026-10-19 et le
        // sert comme toute page de la racine, mais renvoie toujours `/pro/…`
        // vers la racine — l'ancienne adresse de la boutique
        // (gateway/src/routes.ts, `resolveTarget`). Pas d'enfant sous `pro`.
        path: 'pro',
        data: pageTitle('proLanding'),
        loadComponent: () => import('./client/pro-landing/pro-landing').then((m) => m.ProLanding),
      },
      {
        // LA PORTE PRO : le lien que donne la commerciale (plan
        // `le-profil-et-l-ouverture-de-compte-pro.md`, « La porte pro »). Sans garde : on ouvre son compte
        // à tous les niveaux de la boutique, c'est même tout l'intérêt quand
        // elle est fermée.
        //
        // 🔴 CE N'EST PLUS UN ÉCRAN À ELLE depuis le 2026-09-21 (handoff
        // `handoff-inscription`, §1) : l'inscription porte les DEUX portes sur
        // une page, et cette adresse ouvre la même, du côté pro. L'adresse
        // reste — la commerciale l'a distribuée — mais elle ne mène plus à un
        // second formulaire qui aurait à rester d'accord avec le premier.
        //
        // ⚠️ Pas une redirection : une redirection vers `/inscription` perdrait
        // justement ce que cette adresse dit, à savoir QUELLE porte ouvrir. Le
        // `data` le dit sans qu'aucun paramètre d'URL ait à le porter.
        path: 'ouverture-compte-pro',
        data: { ...pageTitle('proOpening'), door: 'pro' },
        loadComponent: () => import('./login/accueil-page/accueil-page').then((m) => m.AccueilPage),
      },
      {
        // LE SUIVI, PUIS LA MÉMOIRE. Deux registres et l'ordre n'est pas
        // négociable : ce qui est en route d'abord, ce qui est passé ensuite.
        path: 'mes-commandes',
        data: pageTitle('orders'),
        loadComponent: () =>
          import('./client/mes-commandes/commandes-page/commandes-page').then(
            (m) => m.CommandesPage,
          ),
      },
      {
        // « MES FACTURES », sa page depuis le 2026-10-21 (plan
        // `plan-page-mes-factures.md`) : elle a quitté le dossier, où elle
        // n'était qu'une carte. Écran de SOCIÉTÉ, même garde que le dossier.
        path: 'mes-factures',
        canActivate: [companyWorkspaceGuard],
        data: pageTitle('invoices'),
        loadComponent: () =>
          import('./client/mes-factures/invoices-page/invoices-page').then((m) => m.InvoicesPage),
      },
      {
        // « MES PANIERS RÉCURRENTS » (`commandes/paniers-recurrents/les-paniers-recurrents.md` et
        // § 7) : l'adresse que donne l'e-mail des nouvelles CGV. Écran de
        // SOCIÉTÉ, même garde que les factures.
        path: 'paniers-recurrents',
        canActivate: [companyWorkspaceGuard],
        data: pageTitle('baskets'),
        loadComponent: () =>
          import('./client/paniers-recurrents/baskets-page/baskets-page').then(
            (m) => m.BasketsPage,
          ),
      },
      // LE PLANIFICATEUR DE COMMANDES (plan `plan-planificateur-de-commandes.md`,
      // § 6.1) : écran de SOCIÉTÉ, derrière la clé `orderPlanner` (Q7) — la
      // même lecture que le menu, exemption comprise.
      {
        path: 'planificateur',
        canActivate: [companyWorkspaceGuard, plannerOpenGuard],
        data: pageTitle('planner'),
        loadComponent: () =>
          import('./client/planner/planner-page/planner-page').then((m) => m.PlannerPage),
      },
      {
        // LE DOSSIER, écrit pour celui qui le possède. Sept cartes et pas sept
        // écrans : le back-office a des onglets parce qu'un commercial y passe
        // la journée ; un client y passe deux fois par an.
        path: 'mon-compte',
        // En perso, pour qui a une société : fermé (cf. la garde).
        canActivate: [companyWorkspaceGuard],
        data: pageTitle('account'),
        loadComponent: () =>
          import('./client/mon-compte/compte-page/compte-page').then((m) => m.ComptePage),
      },
      {
        // LES SITES D'UN COMPTE PRINCIPAL, et la carte de chacun
        // (`carte-des-sites.md`, § 2). L'écran ne liste que les sites que
        // son propriétaire ou son administrateur règle ; le serveur tient le mur.
        path: 'mes-sites',
        canActivate: [companyWorkspaceGuard],
        data: pageTitle('sites'),
        loadComponent: () =>
          import('./client/site-menu/sites-page/sites-page').then((m) => m.SitesPage),
      },
      {
        // LA CARTE COMMUNE des sites du principal affiché (`carte-des-sites.md`, § 6).
        path: 'mes-sites/carte-commune',
        canActivate: [companyWorkspaceGuard],
        data: pageTitle('commonMenu'),
        loadComponent: () =>
          import('./client/site-menu/common-menu-page/common-menu-page').then(
            (m) => m.CommonMenuPage,
          ),
      },
      {
        // LA CARTE DE SON SITE, lue par ses membres (§ 3.2 : le site lit, il ne
        // règle pas). Atteinte par la mention du rayon.
        path: 'ma-carte',
        canActivate: [companyWorkspaceGuard],
        data: pageTitle('myMenu'),
        loadComponent: () =>
          import('./client/site-menu/my-menu-page/my-menu-page').then((m) => m.MyMenuPage),
      },
      {
        path: 'mes-sites/:subAccountId/carte',
        canActivate: [companyWorkspaceGuard],
        data: pageTitle('siteMenu'),
        loadComponent: () =>
          import('./client/site-menu/site-menu-page/site-menu-page').then((m) => m.SiteMenuPage),
      },
      {
        // LA PAGE DE LA PERSONNE. `authenticatedGuard` et RIEN D'AUTRE : aucune
        // garde de société, parce que ce sujet — qui je suis, comment j'entre —
        // existe pour tout le monde, avec ou sans entreprise (plan
        // `le-profil-et-l-ouverture-de-compte-pro.md`, « La page `/mon-profil` »). Lui poser `companyWorkspaceGuard`
        // reproduirait le défaut qu'elle corrige : « Mon compte » répondait par
        // un formulaire de SIRET à qui demandait son compte.
        path: 'mon-profil',
        canActivate: [authenticatedGuard],
        data: pageTitle('profile'),
        loadComponent: () =>
          import('./client/profile/profile-page/profile-page').then((m) => m.ProfilePage),
      },
      {
        // LA FIDÉLITÉ DE LA PERSONNE (plan des points, §12, E1.3). Particulier
        // seulement : « tant qu'on n'a pas ouvert la fidélité aux pros, on
        // n'affiche pas de fidélité en pro » (Hugo, 2026-09-27) — un espace
        // société est renvoyé à son accueil. Programme fermé, la page le dit
        // sans promettre « bientôt », et le menu n'y mène pas.
        path: 'ma-fidelite',
        canActivate: [authenticatedGuard, personalWorkspaceGuard],
        data: pageTitle('loyalty'),
        loadComponent: () =>
          import('./client/ma-fidelite/fidelite-page/fidelite-page').then((m) => m.FidelitePage),
      },
      {
        // LA BOUTIQUE CLIENTE et ses rayons.
        //
        // 🔴 À LA RACINE depuis le 2026-09-21 (Hugo : « pourquoi passer par
        // commande ? »). Elle a vécu sous `nouvelle-commande/`, puis sous
        // `commande/`, au motif qu'elle est « la SUITE d'une commande en
        // cours ». Elle ne l'est pas : le rayon se VISITE sans avoir rien
        // choisi — c'est ce que promet « je visite la boutique », et c'est la
        // raison pour laquelle son garde est `browse` et non `order`. Le
        // préfixe affirmait donc le contraire de ce que l'écran permet.
        //
        // ⚠️ Le reste du tunnel garde `commande/` : le panier, le règlement et
        // la confirmation sont, eux, une commande en cours. La boutique était
        // la seule des quatre à ne pas l'être.
        //
        // 🔴 LA RAISON ÉCRITE ICI ÉTAIT FAUSSE. Elle disait « `/boutique` est
        // prise par la boutique PRO » — or cette route est partie avec le
        // panier hérité le 2026-09-06, ce que le commentaire de `proRoutes`
        // dit lui-même vingt lignes plus haut. Vérifié le 2026-09-21 : aucun
        // `path: 'boutique'` dans ce fichier. Une justification qui parle
        // d'ailleurs survit à ce qui la rendait vraie, et fait garder un
        // détour pour une raison qui n'existe plus.
        path: 'boutique',
        data: pageTitle('shop'),
        loadComponent: () => import('./client/shop/shop-page/shop-page').then((m) => m.ShopPage),
        // LA FICHE D'UN ARTICLE a son adresse, stable pour toujours (Hugo,
        // 2026-10-23) : `/boutique/article/<sku>`. Un enfant SANS composant :
        // la boutique reste montée derrière la fiche, et le retour du
        // navigateur rend la grille telle qu'on l'a laissée. Cf. `PieceAddress`.
        children: [
          { path: '', children: [] },
          { path: `${PRODUCT_SEGMENT}/:${PIECE_SKU_PARAM}`, children: [] },
        ],
      },
      {
        // LE RÈGLEMENT, et il porte l'identifiant de la commande. Elle EXISTE
        // déjà quand on arrive ici : l'adresse doit donc survivre à un
        // rechargement, et se rouvrir plus tard sur une commande restée à payer.
        // Un panneau dans le panier n'aurait tenu ni l'un ni l'autre.
        path: 'reglement/:id',
        data: pageTitle('payment'),
        // En visite pro, on ne règle pas : la connexion d'abord (2026-10-19).
        // Sans le paiement en mémoire, un client connecté seulement : c'est
        // ici qu'arrive un lien de règlement envoyé ou copié.
        canActivate: [noProVisitGuard, settleGuard],
        loadComponent: () =>
          import('./client/commande/reglement-page/reglement-page').then((m) => m.ReglementPage),
      },
      {
        // UNE COMMANDE, tiroir ouvert : le bouton « Voir ma commande » du
        // courriel de confirmation d'un compte (avant le 2026-11-07, le lien
        // « Gérer ou annuler ma commande ») (doc
        // `annulation-par-le-client.md`, décision du 2026-10-13). Gardée : la
        // connexion est demandée, et `returnTo` ramène ici après elle.
        path: 'mes-commandes/:orderId',
        data: pageTitle('orders'),
        canActivate: [authenticatedGuard],
        loadComponent: () =>
          import('./client/mes-commandes/commandes-page/commandes-page').then(
            (m) => m.CommandesPage,
          ),
      },
      {
        // LE QR DE RETRAIT, par son identifiant de commande. Il vit sous
        // `mes-commandes/` et pas sous `commande/` : on le rouvre le
        // lendemain matin, depuis l'historique ou un signet, longtemps après
        // que la commande a cessé d'être « nouvelle ».
        path: 'mes-commandes/retrait/:id',
        data: pageTitle('pickupQr'),
        loadComponent: () =>
          import('./client/mes-commandes/retrait-page/retrait-page').then((m) => m.RetraitPage),
      },
      {
        // MODIFIER UNE COMMANDE PASSÉE (voir `documentation/commandes/modification/modifier-une-commande.md`,
        // § 2.2 « Le chemin d'une modification ») : une page et non un panneau — elle compose un panier entier,
        // ouvre les dialogues de retrait, et doit survivre à un rechargement.
        path: 'mes-commandes/modifier/:id',
        data: pageTitle('orderRevision'),
        canActivate: [authenticatedGuard],
        loadComponent: () =>
          import('./client/order-revision/order-revision-page/order-revision-page').then(
            (m) => m.OrderRevisionPage,
          ),
      },
      {
        // L'ANNULATION DE L'INVITÉ (doc `annulation-par-le-client.md`,
        // C6.4) : le lien de son courriel de confirmation. Sans garde — un
        // invité n'a pas de compte. Le jeton est dans le FRAGMENT
        // (`/annuler#<id>.<jeton>`), jamais dans le chemin : le serveur ne le
        // voit pas, et la page ne l'envoie que dans le corps d'un `POST`.
        path: 'annuler',
        data: pageTitle('guestOrder'),
        loadComponent: () =>
          import('./client/order-cancellation/guest-cancel-page/guest-cancel-page').then(
            (m) => m.GuestCancelPage,
          ),
      },
      {
        // LE LIEN DE PAIEMENT (doc `documentation/payment/les-liens-de-paiement.md`) :
        // le comptable d'un client paie sans compte. Sans garde, sans
        // menu. Le jeton est dans le chemin de la PAGE ; il ne part vers l'API
        // que dans le corps d'un `POST`.
        path: 'payer/:jeton',
        data: pageTitle('payLink'),
        loadComponent: () =>
          import('./client/pay-link/pay-link-page/pay-link-page').then((m) => m.PayLinkPage),
      },
      {
        // LES CGV, à une adresse qu'on partage (plan
        // `legal/cgv-par-audience.md`, Partie 1). Sans
        // garde : les deux textes sont publics. `?pour=pro` ouvre le texte
        // professionnel — le lien d'une landing pro. Le pied de page ouvre le
        // même contenu en dialogue.
        path: 'cgv',
        data: pageTitle('salesTerms'),
        loadComponent: () =>
          import('./client/sales-terms-page/sales-terms-page').then((m) => m.SalesTermsPage),
      },
      {
        path: 'confirmation-de-commande',
        data: pageTitle('orderConfirmed'),
        loadComponent: () =>
          import('./client/commande/confirmation-page/confirmation-page').then(
            (m) => m.ConfirmationPage,
          ),
      },
      {
        // L'ENTRÉE : la cible de la connexion. Elle n'a pas d'écran — la garde
        // redirige toujours vers l'accueil de l'espace (`/bienvenue` en perso,
        // `/nouvelle-commande` dans une société), qu'on ne connaît qu'au retour
        // d'Auth0.
        path: 'accueil',
        canActivate: [workspaceHomeGuard],
        loadComponent: () =>
          import('./client/workspace-reload/workspace-reload').then((m) => m.WorkspaceReload),
      },
      {
        // Le détour de la bascule d'espace : un écran vide, traversé sans
        // toucher à l'adresse, pour que la page de destination se remonte à
        // neuf (cf. `ClientWorkspaceSwitch`). Aucun menu n'y mène.
        path: 'changement-d-espace',
        loadComponent: () =>
          import('./client/workspace-reload/workspace-reload').then((m) => m.WorkspaceReload),
      },
      // `/connexion` mène là où l'on se connecte — donc à l'INSCRIPTION depuis
      // le 2026-09-16, et non plus à `/bienvenue`, qui porte maintenant
      // l'accueil public. Y envoyer qui clique « se connecter » l'aurait déposé
      // devant un bandeau de retrait.
      { path: 'connexion', pathMatch: 'full', redirectTo: 'inscription' },
      {
        // LE LIEN DE L'E-MAIL D'INVITATION (2026-10-09) : il part aussitôt sur
        // la connexion par code. Sans garde, comme l'inscription : on entre
        // à tous les niveaux de la boutique. Aucune adresse dans l'URL.
        path: 'connexion/code',
        data: pageTitle('connection'),
        loadComponent: () =>
          import('./login/email-code-entry/email-code-entry').then((m) => m.EmailCodeEntry),
      },
      {
        // LES REFUS D'AUTH0 (2026-10-09) : le SDK y dépose la personne quand le
        // retour porte une erreur (`errorPath`). Sans garde : on n'est pas
        // connecté, par définition.
        path: 'connexion/erreur',
        data: pageTitle('connection'),
        loadComponent: () =>
          import('./login/sign-in-failure/sign-in-failure').then((m) => m.SignInFailure),
      },
      // 🔴 `/mon-espace` A ÉTÉ RETIRÉE le 2026-09-21 (Hugo : « bienvenue
      // centralise tout »). Son écran répondait « qu'est-ce qui m'attend
      // aujourd'hui ? », ce que `/bienvenue` fait désormais pour les trois
      // états. Son puits « Prêt pour vous » n'a plus d'objet : une commande en
      // suivi y RESTE tant qu'elle n'est pas retirée, et c'est le suivi qui
      // répond.
      //
      // ⚠️ L'adresse, elle, reste servie — elle a été le point d'arrivée de la
      // connexion en perso, et des signets la portent.
      { path: 'mon-espace', pathMatch: 'full', redirectTo: 'bienvenue' },
      // 🔴 LES ANCIENNES ADRESSES RESTENT VALIDES, et le sens des redirections
      // s'est INVERSÉ le 2026-09-20 : `commande/*` était la vieille adresse et
      // renvoyait vers `nouvelle-commande/*` ; c'est maintenant l'inverse. Un
      // lien partagé, un signet, un e-mail de confirmation parti la semaine
      // dernière — tous pointent encore sur `nouvelle-commande/*`, et doivent
      // continuer d'ouvrir le même écran.
      //
      // ⚠️ Elles ne se retirent pas avec l'écran : une adresse servie une fois
      // est servie pour toujours. C'est la même règle que le §0 du CLAUDE.md
      // pour un champ de contrat.
      { path: 'nouvelle-commande/boutique', redirectTo: 'boutique' },
      { path: 'commande/boutique', redirectTo: 'boutique' },
      // 🔴 LE PANIER N'EST PLUS UN ÉCRAN (2026-09-21) : c'est un dialogue, qui
      // s'ouvre par-dessus le rayon depuis la pastille de la barre. Ses deux
      // adresses mènent donc au RAYON — de là, le panier est à un geste, et sa
      // pastille porte déjà son compte. Un dialogue ne se restaure pas depuis
      // une URL : l'y renvoyer aurait demandé de rouvrir un panneau au
      // chargement, c'est-à-dire de réinventer une page.
      // 🔴 L'ÉCRAN DU MODE DE SERVICE A DISPARU le 2026-09-21. Ses deux
      // questions — où, et quand — se posent en DIALOGUES, depuis l'accueil
      // comme depuis le panier : on ne quitte plus ce qu'on fait pour y
      // répondre. L'adresse mène donc à l'accueil, qui porte les portes.
      { path: 'nouvelle-commande', pathMatch: 'full', redirectTo: 'bienvenue' },
      { path: 'nouvelle-commande/panier', redirectTo: 'boutique' },
      { path: 'commande/panier', redirectTo: 'boutique' },
      { path: 'nouvelle-commande/reglement/:id', redirectTo: 'reglement/:id' },
      { path: 'commande/reglement/:id', redirectTo: 'reglement/:id' },
      { path: 'nouvelle-commande/confirmee', redirectTo: 'confirmation-de-commande' },
      { path: 'commande/confirmee', redirectTo: 'confirmation-de-commande' },
    ],
  },
  ...proRoutes,
  { path: '**', redirectTo: '' },
];
