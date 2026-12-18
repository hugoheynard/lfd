import { type Routes } from '@angular/router';

import { anyPermissionGuard, permissionGuard } from '../auth/permission.guard';
import { adminEntryPermissions } from '../shared/workspace-rail/workspaces';
import { firstAdminView } from './first-admin-view';

/** Les routes de la section **Admin** — annuaire staff, accès, journal. */
export const adminRoutes: Routes = [
  {
    // ADMIN — ce qui se règle sur les GENS, par opposition aux Réglages, qui
    // portent sur le commerce (retraits, catalogue, tarification, facturation).
    // Deux vues qui vivaient chacune ailleurs, et mal : « Utilisateurs » sous
    // Réglages avec un garde d'exception, « Accès à remettre » dans le menu
    // principal pour un geste rare. Les deux répondent à la même question —
    // qui entre, et avec quoi.
    //
    // ⚠️ Depuis le 2026-09-14, « Accès aux fonctionnalités » s'y ajoute alors
    // qu'il porte sur le commerce : il répond à la même question, pour tout le
    // monde à la fois (`le-profil-et-l-ouverture-de-compte-pro.md`).
    //
    // Le garde du parent laisse entrer qui lit AU MOINS UNE vue, et chaque vue
    // porte le sien (Hugo, 2026-10-19). Il exigeait `b2b_companies:read` alors
    // que l'entrée du menu s'affichait aussi sous `staff_access:read` : qui
    // n'avait que ce dernier voyait « Admin » et se faisait refuser. Les deux
    // lisent désormais la même liste, tirée de `ADMIN_VIEWS`.
    path: 'admin',
    canActivate: [anyPermissionGuard(...adminEntryPermissions())],
    title: 'Admin — LFC B2B admin',
    loadComponent: () => import('./admin-page/admin-page').then((m) => m.AdminPage),
    children: [
      // `/admin` mène à la PREMIÈRE vue que ces droits ouvrent, dans l'ordre du
      // rail — « Accès à remettre » n'est pas lisible par tout le monde.
      { path: '', pathMatch: 'full', redirectTo: firstAdminView },
      {
        path: 'acces-en-attente',
        canActivate: [permissionGuard('b2b_companies:read')],
        title: 'Accès à remettre — LFC B2B admin',
        loadComponent: () =>
          import('./acces-en-attente/acces-en-attente-page').then((m) => m.AccesEnAttentePage),
      },
      {
        path: 'utilisateurs',
        // `staff:read` et non `companies:read` : l'annuaire de l'équipe est la
        // seule ressource que le catalogue réserve à `admin`. Hériter du garde
        // du parent ouvrait l'écran à quiconque lit les sociétés, et chaque
        // appel y rendait 403.
        canActivate: [permissionGuard('staff_access:read')],
        title: 'Utilisateurs — LFC B2B admin',
        loadComponent: () =>
          import('./staff-users/reglages-staff-users-page').then((m) => m.ReglagesStaffUsersPage),
      },
      {
        // Les RÔLES, à côté des utilisateurs et sous le même droit : définir un
        // droit et l'attribuer sont le même pouvoir vu de deux côtés. Les
        // séparer donnerait à quelqu'un celui de fabriquer des droits sans
        // celui de les donner — ce qui n'a de sens ni pour l'un ni pour l'autre.
        path: 'roles',
        canActivate: [permissionGuard('staff_access:read')],
        title: 'Rôles — LFC B2B admin',
        loadComponent: () => import('./roles/roles-page').then((m) => m.RolesPage),
      },
      {
        // ORDRE — avant `roles/:key` : sans cela « nouveau » serait lu comme la
        // clé d'un rôle, et la page dirait « ce rôle n'est pas modifiable ».
        // Même piège que « comptes-clients/nouveau », même remède.
        path: 'roles/nouveau',
        canActivate: [permissionGuard('staff_access:write')],
        title: 'Nouveau rôle — LFC B2B admin',
        loadComponent: () =>
          import('./roles/role-editor/role-editor-page').then((m) => m.RoleEditorPage),
      },
      {
        // Une PAGE et non un panneau : un rôle ne restera pas « un libellé et
        // douze niveaux » (portées, conditions, qui peut l'attribuer), et
        // chacune de ces additions étoufferait un panneau latéral.
        path: 'roles/:key',
        canActivate: [permissionGuard('staff_access:write')],
        title: 'Modifier un rôle — LFC B2B admin',
        loadComponent: () =>
          import('./roles/role-editor/role-editor-page').then((m) => m.RoleEditorPage),
      },
      {
        // Sa PROPRE ressource, pas `b2b_settings` ni le `companies:read` du
        // parent : ouvrir ou couper la vente en ligne pèse plus qu'une zone de
        // livraison (`documentation/auth-inscription/le-profil-et-l-ouverture-de-compte-pro.md`, « L'accès aux fonctionnalités »).
        // Le commercial la lit, seul l'administrateur l'écrit — l'écran le suit.
        path: 'feature-access',
        canActivate: [permissionGuard('b2b_feature_access:read')],
        title: 'Accès aux fonctionnalités — LFC B2B admin',
        loadComponent: () =>
          import('./feature-access/feature-access-page/feature-access-page').then(
            (m) => m.FeatureAccessPage,
          ),
      },
      {
        path: 'journal',
        // `activity:read` : le journal traverse les modules, il a sa ressource.
        // Hériter du garde du parent l'ouvrirait à quiconque lit les sociétés.
        canActivate: [permissionGuard('activity:read')],
        title: 'Journal d’activité — LFC B2B admin',
        loadComponent: () => import('./journal/journal-page').then((m) => m.JournalPage),
      },
      {
        // LES DESTINATAIRES DES AVIS — à qui part un e-mail que le système écrit
        // à l'équipe, sous SON droit (`staff_notice_audiences`, plan
        // `documentation/payment/les-liens-de-paiement.md`).
        path: 'destinataires-des-avis',
        canActivate: [permissionGuard('staff_notice_audiences:read')],
        title: 'Destinataires des avis — LFC B2B admin',
        loadComponent: () =>
          import('./notice-audiences/notice-audiences-page/notice-audiences-page').then(
            (m) => m.NoticeAudiencesPage,
          ),
      },
      {
        // LE WEBHOOK DE LA VITRINE — les abonnés (l'agence du site vitrine),
        // leurs cases et le journal des envois, sous SON droit (`lfd_webhooks`,
        // webhooks/vitrine.md). Venu de Gestion Boutique le 2026-10-19 (Hugo).
        path: 'webhook-vitrine',
        canActivate: [permissionGuard('lfd_webhooks:read')],
        title: 'Webhook vitrine — LFC B2B admin',
        loadComponent: () =>
          import('../vitrine-webhook/vitrine-webhook-page/vitrine-webhook-page').then(
            (m) => m.VitrineWebhookPage,
          ),
      },
    ],
  },
];
