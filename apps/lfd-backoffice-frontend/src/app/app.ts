import { CustomerRequestsInbox } from './b2b/demandes/customer-requests-inbox.store';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
  type ActivatedRouteSnapshot,
} from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';

import { NavCountsService } from './nav-counts.service';
import { watchCompanySubjects } from './comptes-clients/company-cache/company-subjects';
import { headerNameOf, headerSectionOf, pageNameOf } from './page-name';
import {
  FoldAppShellComponent,
  FoldAvatarDetailComponent,
  FoldButtonComponent,
  FoldButtonIconComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldMenuComponent,
  FoldMenuItemComponent,
  FoldMenuSectionComponent,
  FoldNavGroupComponent,
  FoldNavLauncherComponent,
  FoldNavSectionComponent,
  FoldNavTileComponent,
  FoldPanelHostComponent,
  FoldLoadingStateComponent,
  FoldSpinnerComponent,
  FoldSurfaceDirective,
  FoldToastContainerComponent,
  foldMediaQuery,
} from 'fold-ng';

import { PermissionsStore } from './auth/permissions.store';
import { UiPrefsStore } from './shared/ui-prefs/ui-prefs.store';
import { DEV_TOOLS } from './dev/dev-tools';
import { StaffAuth } from './auth/staff-auth';
import { StaffLoginPage } from './auth/staff-login/staff-login';
import { PushNotificationsService } from './shared/push/push-notifications.service';
import { NewVersionBanner } from './shared/new-version-banner/new-version-banner';
import { GlobalSearch } from './shared/global-search/global-search';
import { NotificationBell } from './shared/notifications/notification-bell/notification-bell';
import { BRAND_PINK_TINT } from './shared/menu-tints';
import { groupRailItems, WorkspaceRailStore } from './shared/workspace-rail/workspace-rail.store';
import { WorkspaceCatalogue, isExploitationUrl } from './shared/workspace-rail/workspaces';
import { publishAppHeaderBottom } from './shared/viewport/app-header-bottom';
import { UserMenu } from './shared/user-menu/user-menu';
import { FINANCE_GATE, financeSpaceEntry } from './shared/app-spaces/finance-entry';
import { AppSpaceStore } from './shared/app-spaces/app-space.store';
import { AppSpaceSwitcher } from './shared/app-space-switcher/app-space-switcher';

/**
 * Racine de l'app **B2B admin** (staff) : un rail de navigation + le contenu
 * routé.
 *
 * C'est aussi ici que se joue la **porte d'entrée** hors du shell : tant que la
 * session n'est pas résolue — ou qu'elle est vide — la coquille n'est pas rendue
 * du tout. Un rail de menu derrière un écran de connexion n'offrirait que des
 * liens qui échoueraient tous, et le premier clic partirait sans jeton.
 *
 * La porte est ici plutôt que dans un garde de route parce qu'elle ne dépend
 * d'AUCUNE route : elle vaut pour les vingt écrans, et l'adresse demandée est
 * restaurée après le retour d'Auth0 (cf. `StaffAuth`) — donc rien à recopier
 * dans un `returnTo` sur chaque route.
 */
@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UserMenu,
    AppSpaceSwitcher,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    FoldAppShellComponent,
    FoldAvatarDetailComponent,
    FoldButtonComponent,
    FoldButtonIconComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldMenuComponent,
    FoldMenuItemComponent,
    FoldMenuSectionComponent,
    FoldNavGroupComponent,
    FoldNavLauncherComponent,
    FoldNavSectionComponent,
    FoldNavTileComponent,
    FoldPanelHostComponent,
    FoldLoadingStateComponent,
    FoldSpinnerComponent,
    FoldSurfaceDirective,
    FoldToastContainerComponent,
    GlobalSearch,
    NewVersionBanner,
    NotificationBell,
    StaffLoginPage,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  /** Rail primaire : déployé par défaut, repliable via le chevron intégré. */
  protected readonly menuExpanded = signal<boolean | undefined>(true);
  /**
   * Navigation mobile — quand le shell est mobile ({@link touchOrPhone} :
   * téléphone, ou écran tactile de toute largeur). Le shell ne rend aucun tiroir
   * (`mobileNav="none"`) : ce drapeau ouvre la grille de tuiles, et le burger
   * de l'en-tête le bascule.
   */
  protected readonly mobileNavOpen = signal(false);
  /** Mobile = étroit, OU pointeur principal tactile (une souris branchée sur un portable tactile garde le rail). */
  protected readonly touchOrPhone = foldMediaQuery('(max-width: 768px), (pointer: coarse)');

  private readonly uiPrefs = inject(UiPrefsStore);

  /**
   * Les sections du rail qu'on a pliées, retenues dans CE navigateur (Hugo,
   * 2026-10-13 : « rends-les pliables et garde le choix »). Une section qui
   * porte la page active reste ouverte quoi qu'il arrive (fold le garantit).
   */
  private readonly foldedMenu = signal<Readonly<Record<string, boolean>>>({});

  protected menuFolded(key: string): boolean {
    return this.foldedMenu()[key] ?? !this.uiPrefs.isOpen('menu', key, true);
  }

  protected foldMenu(key: string, folded: boolean): void {
    this.foldedMenu.update((all) => ({ ...all, [key]: folded }));
    this.uiPrefs.setOpen('menu', key, !folded);
  }

  private readonly auth = inject(StaffAuth);
  private readonly permissions = inject(PermissionsStore);

  /**
   * L'espace de travail ouvert, s'il y en a un — ce que rend le rail
   * secondaire. La racine ne sait pas ce qu'il contient : elle affiche ce que
   * l'espace publie (cf. `provideWorkspaceRail`).
   */
  protected readonly workspace = inject(WorkspaceRailStore).rail;

  /**
   * Les vues de l'espace ouvert, rangées par section.
   *
   * Le groupement est une fonction PURE, testée à part : la racine ne fait que
   * rendre ce qu'elle rend, et la règle — l'ordre de la table décide — vit à un
   * seul endroit.
   */
  protected readonly workspaceGroups = computed(() =>
    groupRailItems(this.workspace()?.items ?? []),
  );

  /**
   * Les vues de chaque espace, pour le LANCEUR mobile — qui les montre toutes,
   * y compris celles d'un espace où l'on n'est pas. Le rail secondaire, lui,
   * n'a que l'espace ouvert : c'est la même table, lue deux fois, jamais
   * déclarée deux fois.
   */
  private readonly catalogue = inject(WorkspaceCatalogue);
  protected readonly commercialViews = this.catalogue.views('commercial');
  protected readonly exploitationViews = this.catalogue.views('exploitation');
  protected readonly pimViews = this.catalogue.views('pim');
  protected readonly adminViews = this.catalogue.views('admin');
  protected readonly financeViews = this.catalogue.views('finance');
  protected readonly analyticsViews = this.catalogue.views('analytics');
  protected readonly documentationViews = this.catalogue.views('documentation');

  /** « 7 entrées » — le lanceur de fold parle anglais par défaut. */
  protected readonly entriesLabel = (count: number): string =>
    count === 1 ? '1 entrée' : `${String(count)} entrées`;

  /**
   * Tout se déduit des **permissions**, jamais du rôle : le jour où une
   * dérogation ouvre la croissance à quelqu'un, l'entrée apparaît sans qu'on y
   * touche.
   *
   * Celle-ci n'ouvre plus aucune entrée — « Comptes clients » est une vue du
   * Commercial depuis que le lanceur sait descendre. Elle garde un seul rôle :
   * ne lancer la lecture des compteurs que pour qui a le droit de les lire.
   */
  private readonly canSeeCompanies = computed(() => this.permissions.can('b2b_companies:read'));

  private readonly counts = inject(NavCountsService);
  private readonly requestsInbox = inject(CustomerRequestsInbox);
  private readonly push = inject(PushNotificationsService);
  /** Ce qui attend derrière chaque entrée — `undefined` masque le badge. */
  protected readonly companyBadge = computed(() =>
    this.counts.companyWarnings() > 0 ? this.counts.companyWarnings() : undefined,
  );
  protected readonly accessBadge = computed(() =>
    this.counts.accessPending() > 0 ? this.counts.accessPending() : undefined,
  );
  protected readonly canSeeCommercial = computed(() => this.permissions.can('b2b_growth:read'));
  /**
   * Toutes les commandes (page-commandes.md, C2) : le droit même de la
   * route, pour que l'entrée ne mène jamais à une redirection muette.
   */
  protected readonly canSeeOrders = computed(() => this.permissions.can('b2b_orders:read'));
  /** Les commandes planifiées à reprendre : le droit même de la route, celui de la cloche. */
  protected readonly canSeeUnroutedColumns = computed(() =>
    this.permissions.can('b2b_subscriptions:read'),
  );
  /** Le fournil lit les commandes ; il n'a rien à voir avec le commercial. */
  /**
   * L'espace Analytics lit le même droit que Commercial (`growth:read`) — c'est la même
   * matière, lue pour comprendre plutôt que pour agir. Un droit à part
   * n'aurait de sens que le jour où l'on montrera des chiffres qu'un
   * commercial ne doit pas voir.
   */
  protected readonly canSeeAnalytics = computed(() => this.permissions.can('b2b_growth:read'));

  /**
   * L'Exploitation (2026-10-06) réunit la Production et la Livraison en deux
   * sections (la Supervision en est ressortie le même jour, au premier niveau). L'entrée paraît dès qu'UNE vue est ouverte —
   * lu sur la table des vues, pas sur une liste de droits recopiée : la règle
   * de chaque section est celle de ses vues.
   */
  protected readonly canSeeExploitation = computed(() => this.exploitationViews().length > 0);
  /** Où mène l'entrée : la première vue ouverte, dans l'ordre des sections. */
  protected readonly exploitationLink = computed(
    () => this.exploitationViews()[0]?.link ?? '/production',
  );

  /**
   * La Supervision a son droit à elle : elle montre le nom des clients du jour
   * sans ouvrir les commandes, et ne suit donc pas `b2b_orders:read`.
   */
  protected readonly canSeeSupervision = computed(() =>
    this.permissions.can('b2b_supervision:read'),
  );

  /**
   * Prod manager — le prévisionnel, au premier niveau (2026-10-10), et depuis
   * le lot R3d (2026-10-21) son onglet « Réassorts », qui a gardé le droit de
   * l'ancienne entrée : la fournée OU le prévisionnel.
   */
  protected readonly canSeeProdManager = computed(
    () =>
      // Le prévisionnel, ou les réassorts — un droit à part depuis le
      // 2026-10-28 (Hugo) : la fiche d'atelier seule n'ouvre plus Prod manager.
      this.permissions.can('production_plan:read') ||
      this.permissions.can('production_resupply:read'),
  );

  /**
   * Tour manager — l'organisation des tournées, au premier niveau (2026-10-10).
   * Un seul écran depuis le 2026-10-26 (Hugo, « Feuille de route » retirée) :
   * le seul `delivery_run_sheet:read` ne l'ouvre plus.
   */
  protected readonly canSeeTourManager = computed(() =>
    this.permissions.can('delivery_rounds:read'),
  );

  /** Le Fournil — la fournée du jour, poste à part (2026-10-06), sous son seul droit. */
  protected readonly canSeeBakehouse = computed(() =>
    this.permissions.can('production_worksheet:read'),
  );

  /** Le Colisage — un poste à part (2026-10-04), sous son seul droit. */
  protected readonly canSeePacking = computed(() =>
    this.permissions.can('production_packing:read'),
  );
  /**
   * Le Comptoir s'ouvre à qui sert la file de retrait OU passe une commande
   * pour un pro : ses deux vues relèvent de deux droits depuis le 2026-10-01.
   */
  protected readonly canSeeCounter = computed(
    () =>
      this.permissions.can('handover_counter:read') ||
      (this.permissions.can('b2b_counter:read') && this.permissions.can('b2b_place_order:write')),
  );

  /** Le Coursier — la page du livreur, sous son seul droit. */
  protected readonly canSeeCourier = computed(() => this.permissions.can('delivery_driving:read'));

  /**
   * **L'outillage de développement** — une liste, pas un droit.
   *
   * 🔴 Elle est VIDE dans un build de production, et l'écran qu'elle annonce n'y
   * est même pas émis (cf. `dev-tools.ts`). Un `can('...')` ici aurait suggéré
   * qu'un administrateur en production pourrait le voir en s'accordant un droit
   * — ce qui n'est pas le cas, et ce serait le pire des malentendus pour un
   * bouton qui supprime des sociétés.
   *
   * Une liste plutôt qu'un booléen parce que le libellé voyage avec : écrit dans
   * le gabarit derrière un `@if`, il restait dans le bundle de production, le
   * compilateur ne retirant pas une branche morte.
   */
  protected readonly devTools = DEV_TOOLS;

  /**
   * Les Événements — SON droit, celui que les routes serveur opposent
   * (`@AdminSurface("events")`) et que garde `/evenements`. Une entrée à eux
   * sous le Commercial (Hugo, 2026-12-26), hors de son espace : celui-ci exige
   * `b2b_companies:read`, que la communication n'a pas forcément. Le même
   * `computed` tient le rail et la tuile.
   */
  protected readonly canSeeEvents = computed(() => this.permissions.can('events:read'));

  /** Le PIM — même droit que le catalogue, puisque c'est le catalogue. */
  /** La section « App exploitation » : au moins un des postes du jour ouvert. */
  protected readonly canSeeOperationsApps = computed(
    () =>
      this.canSeeSupervision() ||
      this.canSeeProdManager() ||
      this.canSeeTourManager() ||
      this.canSeeBakehouse() ||
      this.canSeePacking() ||
      this.canSeeCounter() ||
      this.canSeeCourier(),
  );
  /** Le vert pomme de la section : le vert de fold, tiré vers le jaune. */
  protected readonly operationsTint =
    'color-mix(in oklab, var(--fold-ref-green-550), var(--fold-ref-amber-550) 35%)';
  protected readonly canSeePim = computed(() => this.permissions.can('pim_catalog:read'));

  /**
   * La matrice des allergènes — SON droit, celui que ses trois routes serveur
   * opposent (`@AdminSurface("allergen_matrix")`) et que garde sa route
   * (`matrice-allergenes`). Entrée à part, juste sous le Catalogue (Hugo,
   * 2026-10-20) : `pim_catalog` n'y mène pas, et elle seule n'ouvre pas les
   * fiches. Le même `computed` tient le rail et la tuile.
   */
  protected readonly canSeeAllergenMatrix = computed(() =>
    this.permissions.can('allergen_matrix:read'),
  );

  /**
   * La Médiathèque — son droit à elle, celui que le serveur oppose
   * (`@AdminSurface("media_library")`). Elle a quitté le référentiel le
   * 2026-09-23 ; l'entrée suivait encore `pim_catalog` jusqu'au 2026-10-02.
   */
  protected readonly canSeeMedia = computed(() => this.permissions.can('media_library:read'));

  /**
   * La Folie Shop — le droit de son catalogue, celui que ses routes serveur
   * opposent (`@AdminSurface("folie_shop_catalogue")`). Le même `computed`
   * tient l'espace, le rail et les tuiles.
   */
  protected readonly canSeeFolieShop = computed(() =>
    this.permissions.can('folie_shop_catalogue:read'),
  );

  /**
   * Le stock de la Folie Shop — son droit à lui (`folie_shop_stock`), distinct
   * du catalogue : qui tient l'entrepôt n'a pas à tenir les fiches. Qui ne
   * répond que de sa valeur (`folie_shop_stock_value`) entre par la page
   * Valeur.
   */
  protected readonly folieShopStockLink = computed(() => {
    if (this.permissions.can('folie_shop_stock:read')) {
      return '/folie-shop/stock';
    }
    return this.permissions.can('folie_shop_stock_value:read') ? '/folie-shop/stock/valeur' : null;
  });

  /**
   * Les achats de la Folie Shop — leur droit à eux (`folie_shop_purchasing`).
   * Qui ne répond que de la valeur (`folie_shop_stock_value`) entre par les
   * factures, la seule de leurs vues qui lui est ouverte.
   */
  protected readonly folieShopPurchasingLink = computed(() => {
    if (this.permissions.can('folie_shop_purchasing:read')) {
      return '/folie-shop/achats';
    }
    return this.permissions.can('folie_shop_stock_value:read')
      ? '/folie-shop/achats/factures'
      : null;
  });

  /** Le programme de Folie Event : événements, rendez-vous, lieux, thèmes. */
  protected readonly canSeeFolieEvent = computed(() =>
    this.permissions.can('folie_event_programme:read'),
  );

  /** Qui gère quelle société dans Folie Event : un droit à part, qui n'ouvre pas le programme. */
  protected readonly canSeeFolieEventCompanies = computed(() =>
    this.permissions.can('folie_event_settings:read'),
  );

  /** Les textes légaux de Folie Event : un droit à part, tenu par qui suit le juridique. */
  protected readonly canSeeFolieEventLegal = computed(() =>
    this.permissions.can('folie_event_legal:read'),
  );

  /** Le journal des ventes de Folie Event : un droit à part, tenu par la comptabilité. */
  protected readonly canSeeFolieEventJournal = computed(() =>
    this.permissions.can('folie_event_fiscal:read'),
  );

  /** Les clés des billets de Folie Event : un droit à part, car en retirer une annule des billets. */
  protected readonly canSeeFolieEventKeys = computed(() =>
    this.permissions.can('folie_event_keys:read'),
  );

  /**
   * L'export des ventes — les clés de lecture de la Direction, sous son droit
   * `exports`, celui que le serveur oppose. Le même `computed` tient le rail et
   * la tuile.
   */
  protected readonly canSeeExports = computed(() => this.permissions.can('exports:read'));

  /**
   * L'éditeur d'e-mails (S5a) — son droit, celui que les routes serveur
   * `/admin/mail-templates` opposent. Le même `computed` tient le rail et la tuile.
   */
  protected readonly canSeeMailEditor = computed(
    () => this.permissions.can('mail_templates:read') || this.permissions.can('mail_sends:read'),
  );
  /**
   * Où mène « Email Templates » : la page des modèles pour qui les lit, sinon
   * directement le suivi des envois (Hugo, 2026-11-08) — la page des modèles
   * n'appelle que des routes `mail_templates`, qui refuseraient tout.
   */
  protected readonly mailEditorLink = computed(() =>
    this.permissions.can('mail_templates:read') ? '/emails' : '/emails/envois',
  );
  /** La teinte de la section Communication : le rose de la marque. */
  protected readonly communicationTint = BRAND_PINK_TINT;

  /**
   * La section **Gestion Boutique** (Hugo, 2026-10-13) : les opérations
   * datées, sous leur droit (`lfc_operations:read`, depuis le retrait de
   * l'écran du référentiel le 2026-10-16), et les promotions, sous celui de l'espace E-commerce
   * (`b2b_settings:read`, celui de `/b2b`). Elle existe dès que l'une de ses
   * entrées est ouverte ; chacune garde le droit de sa route.
   */
  protected readonly canSeeShopManagement = computed(
    () =>
      this.canSeeSettings() ||
      this.canSeeTargetedPromotions() ||
      this.canSeeCommerceOperations() ||
      this.canSeeOrderGifts() ||
      this.canSeeLoyalty() ||
      this.canSeeSuggestions() ||
      this.canSeeBundles() ||
      this.canSeeFeatured() ||
      this.canSeePriceLimits(),
  );
  /**
   * Les limites de prix : leur droit à elles (`lfc_price_limits`), venues de
   * la Comptabilité le 2026-10-26 (décision de Hugo).
   */
  protected readonly canSeePriceLimits = computed(() =>
    this.permissions.can('lfc_price_limits:read'),
  );
  /** La mise en avant : le droit du catalogue publié (`lfc_catalog`, 2026-10-18). */
  protected readonly canSeeFeatured = computed(() => this.permissions.can('lfc_catalog:read'));
  /** Les suggestions décidées : leur droit à elles (`lfc_suggestions`, 2026-10-18, RS1). */
  protected readonly canSeeSuggestions = computed(() =>
    this.permissions.can('lfc_suggestions:read'),
  );
  /** Les formules : leur droit à elles (`shop_bundles`, 2026-10-19, F2a). */
  protected readonly canSeeBundles = computed(() => this.permissions.can('shop_bundles:read'));
  /** La fidélité : son droit à elle (`lfc_loyalty`, 2026-10-16), pas la comptabilité. */
  protected readonly canSeeLoyalty = computed(() => this.permissions.can('lfc_loyalty:read'));
  /** Les opérations tenues au commerce : leur droit à elles (`lfc_operations`, Q2). */
  protected readonly canSeeCommerceOperations = computed(() =>
    this.permissions.can('lfc_operations:read'),
  );
  /** Les cadeaux de commande : leur droit à eux (`lfc_order_gifts`). */
  protected readonly canSeeOrderGifts = computed(() =>
    this.permissions.can('lfc_order_gifts:read'),
  );
  /** La teinte de la section Gestion Boutique : une sarcelle fold. */
  protected readonly shopManagementTint = 'var(--fold-ref-teal-550)';

  /** La vitrine et les textes de la boutique : le droit de la vitrine. */
  protected readonly canSeeStorefront = computed(() => this.permissions.can('b2b_storefront:read'));
  /**
   * La section **Communication** : la vitrine et les textes de la boutique
   * (Hugo, 2026-10-12 ; la médiathèque en est sortie le 2026-10-13, au
   * premier niveau, au-dessus de la Comptabilité). Elle existe dès que l'une de ses
   * entrées est ouverte ; chacune garde son droit. Elle ne dépend pas des
   * Réglages (`b2b_settings`), sous lesquels le lanceur mobile cachait la
   * vitrine à qui ne l'avait pas.
   *
   * Le pied de page et le contact l'ont rejointe le 2026-10-15 (Hugo), chacun
   * sous le droit qu'il avait dans l'espace E-commerce : la section s'ouvre
   * donc aussi à qui tient l'un d'eux, et à personne d'autre.
   */
  protected readonly canSeeCommunication = computed(
    () => this.canSeeStorefront() || this.canSeeSettings() || this.canSeeContact(),
  );
  /** La carte de contact : le droit de sa route, `b2b_contact:read`. */
  protected readonly canSeeContact = computed(() => this.permissions.can('b2b_contact:read'));

  /**
   * **Outils agent** — l'entrée suit la garde de la route, droit pour droit
   * (`app.routes.ts`, `anyPermissionGuard` de `/outils-agent`).
   *
   * Elle a été gardée sur l'ÉCRITURE du catalogue seule : `pim_catalog:read`
   * n'ouvrait alors aucun outil utile. Depuis le 2026-10-20, il ouvre la
   * trousse des ingrédients en lecture, et l'entrée le suit.
   */
  // Le même « l'un des neuf » que la garde de `/outils-agent` :
  // l'entrée suit la route, sinon un compte médiathèque ou exploitation seul
  // aurait un écran ouvert que rien n'annonce.
  protected readonly canUseAgentTools = computed(
    () =>
      this.permissions.can('pim_catalog:write') ||
      this.permissions.can('media_library:write') ||
      this.permissions.can('ops_health:read') ||
      this.permissions.can('b2b_companies:read') ||
      this.permissions.can('delivery_settings:read') ||
      this.permissions.can('staff_access:read') ||
      this.permissions.can('lfc_suggestions:read') ||
      this.permissions.can('b2b_growth:read') ||
      this.permissions.can('pim_catalog:read'),
  );

  /**
   * **Admin** — on le voit dès qu'on lit AU MOINS UNE de ses vues, et la
   * coquille n'en montre que celles-là (Hugo, 2026-10-19). Tiré de la table
   * des vues, comme le garde de `/admin` (`adminEntryPermissions`) : l'entrée
   * disait `companies` OU `staff_access` quand le garde n'admettait que le
   * premier, et qui n'avait que le second voyait l'entrée et se faisait
   * refuser. Le mur reste, comme toujours, côté backend.
   */
  protected readonly canSeeAdmin = computed(() => this.adminViews().length > 0);
  protected readonly canSeeSettings = computed(() => this.permissions.can('b2b_settings:read'));
  /**
   * Les promotions (plan des promotions, L7-L8) : lues sous l'un OU
   * l'autre droit, comme leur route — la tarification, ou la fiche d'un site.
   */
  protected readonly canSeeTargetedPromotions = computed(
    () =>
      this.permissions.can('b2b_pricing:read') || this.permissions.can('lfc_site_settings:read'),
  );
  /**
   * **Comptabilité** — son propre droit, et surtout pas `b2b_settings`.
   *
   * Ce qui vit derrière cette entrée est notre identité d'émetteur : l'ICS
   * imprimé sur chaque mandat signé, et le compte où l'argent arrive. Un
   * commercial a `b2b_settings: "read"` ; l'accrocher là lui ouvrirait l'écran
   * qui décide de la destination des virements. Seuls l'administrateur et la
   * comptabilité l'ont.
   */
  protected readonly canSeeAccounting = computed(() => this.permissions.can('b2b_accounting:read'));
  /**
   * La carte de santé. Son propre périmètre (`ops:read`), et pas celui des
   * réglages : regarder la flotte n'est pas la régler, et le jour où l'un
   * s'ouvre à quelqu'un l'autre n'a aucune raison de suivre.
   */
  protected readonly canSeeOps = computed(() => this.permissions.can('ops_health:read'));

  private readonly spaces = inject(AppSpaceStore);
  /** L'espace dont le menu s'affiche — lu sur l'adresse (`AppSpaceStore`). */
  protected readonly space = this.spaces.space;
  /** Au téléphone, l'en-tête y dit « FE » : la place manque pour deux noms. */
  protected readonly inFolieEvents = computed(() => this.space() === 'folie-event');
  /** Deux espaces ouverts : la marque devient le sélecteur. */
  protected readonly canSwitchSpace = this.spaces.canSwitch;

  /**
   * Une entrée LFC au moins — les entrées de pied (documentation, réglages,
   * app mobile, outils agent) sont communes aux espaces et ne comptent pas.
   */
  private readonly canSeeLfc = computed(
    () =>
      this.canSeeCommercial() ||
      this.canSeeOrders() ||
      this.canSeeUnroutedColumns() ||
      this.canSeeEvents() ||
      this.canSeeOperationsApps() ||
      this.canSeePim() ||
      this.canSeeAllergenMatrix() ||
      this.canSeeShopManagement() ||
      this.canSeeCommunication() ||
      this.canSeeMailEditor() ||
      this.canSeeAccounting() ||
      this.canSeeExports(),
  );

  /**
   * La **Comptabilité de la société** (espace Finance) : la garde de
   * `/finance`, tenue par le droit d'au moins une vue Finance. Chaque vue garde ensuite le droit
   * exact des routes d'API qu'elle lit (`FINANCE_VIEWS`).
   */
  protected readonly canSeeFinance = computed(() =>
    FINANCE_GATE.some((permission) => this.permissions.can(permission)),
  );

  /**
   * L'atterrissage Finance : la première vue Finance ouverte, derrière la
   * garde de `/finance` ; sinon l'Admin seule (`financeSpaceEntry`).
   */
  private readonly financeEntry = computed(() =>
    financeSpaceEntry((permission) => this.permissions.can(permission), this.financeViews()),
  );

  /**
   * Connecté, mais l'annuaire ne nous connaît pas — ou plus. On le **dit** :
   * une coquille vide et un menu sans entrées ressembleraient à une panne, et
   * la personne appellerait au lieu de demander un accès.
   */
  protected readonly noAccess = computed(
    () => this.permissions.loaded() && this.permissions.permissions().length === 0,
  );

  /** Les droits sont lus — la cloche les attend pour savoir quels fils interroger. */
  protected readonly permissionsLoaded = this.permissions.loaded;

  /** `/admin/me` a rendu 401 : la session est à renouveler, les droits n'ont pas bougé. */
  protected readonly sessionExpired = this.permissions.expired;

  /** `/admin/me` n'a pas répondu (réseau, 5xx) : on ne sait rien, on le dit. */
  protected readonly backofficeUnavailable = this.permissions.unavailable;
  /** Les droits se lisent : la coquille le montre au lieu d'une page vide. */
  protected readonly permissionsLoading = this.permissions.loading;

  /**
   * Repart vers Auth0 et revient sur la page en cours. Un geste de la
   * personne, jamais automatique : une redirection sur `expired` bouclerait
   * si Auth0 rendait encore un jeton refusé.
   */
  protected reconnect(): void {
    this.auth.login(this.router.url);
  }

  /** Relit les droits après une panne du back-office. */
  protected retryPermissions(): void {
    void this.permissions.reload();
  }

  /** Session en cours de résolution : on ne montre ni la porte ni l'app. */
  protected readonly resolving = this.auth.isLoading;

  /** E-mail du staff connecté, quand la session est celle de cette app. */
  protected readonly email = this.auth.email;

  /**
   * Qui est là : « Camille Roux », puis son rôle.
   *
   * Le rôle et non l'e-mail en seconde ligne — on connaît sa propre adresse,
   * alors que « sous quel rôle suis-je entré » décide de ce que l'écran montre.
   *
   * Sans fiche staff lue (session résolue mais `/admin/me` pas encore revenu,
   * ou compte inconnu du backend), on retombe sur l'e-mail : écrire un nom
   * générique serait affirmer une identité qu'on n'a pas.
   */
  protected readonly whoPrimary = computed(() => {
    const me = this.permissions.identity();
    return me ? `${me.firstName} ${me.lastName}`.trim() : (this.email() ?? 'Session');
  });

  /** L'adresse de la fiche staff, lue en base ; celle d'Auth0 à défaut (le jeton ne la porte pas toujours). */
  protected readonly whoEmail = computed(() => this.permissions.identity()?.email ?? this.email());

  protected readonly whoSecondary = computed(() => {
    const me = this.permissions.identity();
    // Le libellé vient du serveur, lu dans la définition du rôle : un rôle créé
    // à l'écran n'a pas d'entrée dans le contrat (plan-roles-lus-en-base §3.5).
    return me ? me.roleLabel : '';
  });

  /**
   * Montrer la porte ? Seulement quand cette app porte sa propre session et que
   * personne n'y est entré. Sur un poste sans Auth0 configuré, `ownsSession` est
   * faux : l'app s'affiche, et c'est le **backend** qui refuse ou non les
   * appels. Le front n'a jamais été le mur.
   */
  protected readonly locked = computed(
    () => this.auth.ownsSession && !this.auth.isAuthenticated() && !this.auth.isLoading(),
  );

  private readonly router = inject(Router);

  /**
   * **Le nom de l'écran ouvert**, pour le fil de la barre.
   *
   * Lu sur la route plutôt que tenu à la main : le titre est déjà déclaré une
   * fois par écran (c'est ce que porte l'onglet du navigateur), et une seconde
   * liste de noms dériverait de la première au premier renommage.
   *
   * 🔴 L'instantané est relu à chaque `NavigationEnd` et non observé en
   * continu : `routerState` n'est pas un signal, donc seul cet événement dit
   * qu'il a changé. Le lire ailleurs rendrait un nom périmé d'une navigation.
   */
  protected readonly pageName = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map(() => pageNameOf(deepest(this.router.routerState.snapshot.root).title)),
    ),
    { initialValue: null },
  );

  /**
   * L'entrée Exploitation est allumée sur ses DEUX racines d'adresse
   * (`/production`, `/livraison`) : `routerLinkActive` ne
   * compare qu'au lien de l'entrée.
   */
  protected readonly exploitationActive = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => isExploitationUrl(event.urlAfterRedirects)),
    ),
    { initialValue: isExploitationUrl(this.router.url) },
  );

  /**
   * Le second membre du fil d'en-tête : l'espace de travail ouvert, sinon
   * l'écran. Un espace nomme déjà sa vue en tête de rail et dans son bandeau —
   * l'en-tête, lui, doit dire OÙ l'on est, pas redire ce qu'on regarde.
   */
  /** L'espace que la route nomme elle-même, faute de rail (le comptoir). */
  private readonly headerSection = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map(() => headerSectionOf(deepest(this.router.routerState.snapshot.root).pathFromRoot)),
    ),
    { initialValue: null },
  );

  protected readonly headerName = computed<string | null>(() =>
    headerNameOf(this.workspace()?.title ?? this.headerSection() ?? undefined, this.pageName()),
  );

  constructor() {
    this.spaces.bindAccess({
      lfc: () => (this.canSeeLfc() ? '/' : null),
      finance: () => this.financeEntry(),
      analytics: () => (this.canSeeAnalytics() ? '/analytics' : null),
      'folie-shop': () => this.folieShopEntry(),
      'folie-event': () => this.folieEventEntry(),
      media: () => (this.canSeeMedia() ? '/mediatheque' : null),
      ops: () => (this.canSeeOps() ? '/sante' : null),
      admin: () => (this.canSeeAdmin() ? '/admin' : null),
    });

    // Les feuilles du bas montent jusqu'à la barre (Hugo, 2026-11-03).
    publishAppHeaderBottom();

    // La lecture ne peut pas partir avant la session : sans jeton, `/admin/me`
    // rendrait 401 et on conclurait « aucun accès » à tort.
    effect(() => {
      if (!this.resolving() && !this.locked()) {
        void this.permissions.ensureLoaded();
      }
    });

    // Les compteurs du menu partent avec les permissions, et pas avant : sans
    // droits résolus, les deux lectures reviendraient en 403 et laisseraient
    // des badges à zéro qui ressembleraient à « rien à faire ».
    effect(() => {
      if (this.canSeeCompanies()) {
        void this.counts.refresh();
      }
    });
    // Le badge des comptes suit le numéro `companies` : un compte changé
    // ailleurs le recompte sans attendre une navigation.
    watchCompanySubjects(['companies'], () => this.counts.refreshCompanies());

    // Le compte des demandes clients à traiter, tous types, pour l'entrée
    // « Demandes clients » du Commercial (rail et tuiles). Même précaution : seulement avec le droit de lire.
    effect(() => {
      if (this.permissions.can('b2b_contact:read')) {
        void this.requestsInbox.refresh();
      }
    });

    // Rattraper un abonnement aux notifications devenu caduc — une ROTATION de
    // la paire VAPID le scelle définitivement, et aucun serveur ne peut le
    // réparer : seul le navigateur en fabrique un neuf. La permission, elle,
    // reste acquise, donc le remplacement est silencieux et il suffit d'ouvrir
    // l'app. Sans cela, chacun devrait aller réactiver à la main, sur chaque
    // appareil, sans que rien ne le lui dise.
    //
    // Ne coûte un appel qu'à qui est DÉJÀ abonné : le service sort tout de
    // suite si le navigateur n'a pas d'abonnement.
    effect(() => {
      if (!this.resolving() && !this.locked()) {
        void this.push.reconcile();
      }
    });
  }

  /** L'entrée de l'espace Folie Events : le programme, sinon le premier écran de ses autres droits. */
  protected folieEventEntry(): string | null {
    if (this.canSeeFolieEvent()) {
      return '/folie-event';
    }
    if (this.canSeeFolieEventCompanies()) {
      return '/folie-event/societes';
    }
    if (this.canSeeFolieEventLegal()) {
      return '/folie-event/legal';
    }
    if (this.canSeeFolieEventJournal()) {
      return '/folie-event/journal';
    }
    return this.canSeeFolieEventKeys() ? '/folie-event/cles' : null;
  }

  /** L'entrée de l'espace Folie Shop : son catalogue, sinon son stock, sinon ses achats. */
  private folieShopEntry(): string | null {
    if (this.canSeeFolieShop()) {
      return '/folie-shop';
    }
    return this.folieShopStockLink() ?? this.folieShopPurchasingLink();
  }

  /**
   * Déconnexion : elle ferme la session Auth0 et ramène sur la porte. Sans
   * session propre — dev sans Auth0 configuré — il n'y a rien à fermer, on
   * revient simplement à l'accueil.
   */
  protected logout(): void {
    this.mobileNavOpen.set(false);
    if (this.auth.ownsSession) {
      this.auth.logout();
      return;
    }
    void this.router.navigateByUrl('/');
  }
}

/**
 * La route la plus PROFONDE de l'arbre activé — celle qui nomme l'écran.
 *
 * Une route enfant hérite du titre de son parent quand elle n'en déclare pas,
 * mais l'inverse n'est pas vrai : lire la racine rendrait le nom de la
 * coquille, jamais celui de la vue qu'on regarde.
 */
/** La largeur sous laquelle un poste replie le rail : l'iPad paysage, jusqu'au 13". */

function deepest(route: ActivatedRouteSnapshot): ActivatedRouteSnapshot {
  let current = route;
  while (current.firstChild !== null) {
    current = current.firstChild;
  }
  return current;
}
