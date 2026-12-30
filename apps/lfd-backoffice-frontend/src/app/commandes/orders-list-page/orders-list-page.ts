import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  TemplateRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import type { AdminOrderRow, AdminOrderSort, AdminOrdersPage } from '@lfd/contracts';
import type { AccountAlertView } from '@lfd/backoffice-contracts';
import { NgTemplateOutlet } from '@angular/common';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDateComponent,
  FoldEmptyStateComponent,
  FoldCheckboxComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  FoldSearchComponent,
  FoldTabPanelComponent,
  FoldTabsComponent,
  type FoldPanelHandle,
  type FoldTabItem,
  type FoldTableEmpty,
} from 'fold-ng';

import { FROM_ORDER_LIST } from '../order-list-return';
import { AccountAlertRulesService } from '../../fiche-client/alertes/account-alert-rules.service';
import { PermissionsStore } from '../../auth/permissions.store';
import { inBatches } from '../../shared/in-batches';
import { parisToday } from '../../shared/paris-today';
import { NewOrderDialog } from '../new-order-dialog/new-order-dialog';
import { OrdersListMasthead } from '../orders-list-masthead/orders-list-masthead';
import { scopeDays, scopeOf, type OrdersScope } from '../orders-scope';
import { watchGlobalSubjects } from '../../shared/version/watch-global-subjects';
import {
  ANY,
  CANCELLED_SHOWN,
  CLIENTELE_CHOICES,
  METHOD_CHOICES,
  NO_FILTERS,
  PAYMENT_CHOICES,
  STATUS_CHOICES,
  filtersFromParams,
  filtersToParams,
  filtersToQuery,
  hasFilters,
  type Choice,
  type OrderListFilterKey,
  type OrderListFilters,
  type OrderListTab,
} from '../order-list-filters';
import { SitePaletteStore } from '../../shared/logistics-colors/site-palette.store';
import { AdminOrdersService } from '../orders.service';
import { OrderDraftsList } from '../order-drafts-list/order-drafts-list';
import { OpenShopCartsList } from '../open-shop-carts-list/open-shop-carts-list';
import { AdjustmentQueues } from '../rattrapages/adjustment-queues';
import { ToApproveView } from '../rattrapages/to-approve-view/to-approve-view';
import { ToCloseView } from '../a-clore/to-close-view/to-close-view';
import { ToConfirmView } from '../rattrapages/to-confirm-view/to-confirm-view';
import { OrdersTable } from '../orders-table/orders-table';
import { PointedOrders } from '../orders-table/pointed-orders';
import { tableSortOf } from '../orders-table/orders-table-sort';
import { narrowViewport } from '../../shared/viewport/narrow-viewport';
import { OrderDraftBoardService } from '../order-draft-board.service';
import { OpenShopCartsService } from '../open-shop-carts.service';
import {
  OrdersStatsPanel,
  type OrdersStatsPanelData,
} from '../orders-stats-panel/orders-stats-panel';
import { NewOrderFab } from '../../shared/new-order-fab/new-order-fab';

type LoadState = 'loading' | 'ready' | 'error';

/** Une page de la liste : assez pour une semaine ordinaire, pas toute la table. */
export const ORDER_LIST_PAGE_SIZE = 50;

/**
 * Où en était le défilement de la liste quand on a ouvert une fiche : relu une
 * fois au retour, puis oublié. Au niveau du module parce que la page est
 * détruite pendant la fiche.
 */
let savedListScroll: number | null = null;

/** Combien de temps on attend, au plus, que la liste ait sa hauteur au retour. */
const SCROLL_RESTORE_TIMEOUT_MS = 3000;

/**
 * Le plus grand nombre de commandes que le serveur rend d'un coup : une liste
 * déjà déroulée se relit en peu d'appels, pas en un par tranche de cinquante.
 */
const MAX_READ = 200;

/** À combien du bas la suite se demande : elle arrive avant qu'on l'attende. */
const AHEAD_PX = 600;

/** Le corps, ou le tableau quand c'est lui qui défile (au bureau). */
function scrollerOf(body: HTMLElement): HTMLElement {
  return body.scrollHeight > body.clientHeight
    ? body
    : (body.querySelector<HTMLElement>('.folddt-scroll') ?? body);
}

/**
 * Les listes. Une tentative de règlement par carte abandonnée garde son
 * numéro, mais n'est pas une commande : elle se consulte à part (décidé par
 * Hugo le 2026-11-13).
 */
const TABS: readonly FoldTabItem<OrdersPageTab>[] = [
  { key: 'orders', label: 'Commandes', icon: 'shopping-cart' },
  { key: 'drafts', label: 'Brouillons de l’équipe', icon: 'edit' },
  { key: 'abandoned_attempts', label: 'Tentatives abandonnées', icon: 'credit-card' },
  { key: 'open_carts', label: 'Paniers en cours', icon: 'shopping-cart' },
];

/**
 * « À vérifier » (plan du visa des commandes, V3) : les commandes qu'un client
 * pro a passées seul, que le commercial relit. Seulement sous
 * `b2b_order_review:read` — le serveur refuse la vue sans.
 */
const TO_REVIEW_TAB = {
  key: 'to_review',
  label: 'À vérifier',
  icon: 'check',
} as const satisfies FoldTabItem<OrdersPageTab>;

/**
 * Les onglets de la page. « Brouillons » n'est pas une liste de commandes —
 * une saisie mise de côté n'en est pas une (Hugo, 2026-11-21) : il ne passe
 * ni par les filtres ni par `GET /admin/orders`.
 */
type OrdersPageTab =
  | OrderListTab
  | typeof DRAFTS_TAB
  | typeof OPEN_CARTS_TAB
  | typeof PAYMENT_FAILED_TAB
  | typeof TO_CONFIRM_TAB
  | typeof TO_APPROVE_TAB
  | typeof TO_CLOSE_TAB;
const DRAFTS_TAB = 'drafts';

/**
 * « Paniers en cours » (Hugo, 2026-12-04) : ce que les clients pro composent
 * dans la boutique sans l'avoir commandé. Comme les brouillons, ce ne sont pas
 * des commandes : ni filtres, ni `GET /admin/orders`.
 */
const OPEN_CARTS_TAB = 'open_carts';

/**
 * « À constater » et « Rattrapages à valider » (décidé par Hugo le
 * 2026-12-06, `plan-rattrapages-dans-commandes.md`, lot R3) : constater et
 * corriger une commande après coup sont des gestes de la commande. Ni l'un
 * ni l'autre n'est une liste de commandes : comme les brouillons, ni
 * filtres, ni cadrage, ni `GET /admin/orders` — la recherche seule.
 */
const TO_CONFIRM_TAB = 'to_confirm';
const TO_APPROVE_TAB = 'adjustments_to_approve';
/** « À pointer » : le pointage, par facture du prochain cycle (Hugo, 2026-12-15). */
const TO_CLOSE_TAB = 'to_close';

/**
 * Chaque onglet de rattrapage a son chemin, qui dit où l'on est (décidé par
 * Hugo le 2026-12-06) : la vue arrive par la donnée de la route
 * (`adjustmentsView`), pas par un paramètre.
 */
const ADJUSTMENTS_PATHS: Readonly<
  Record<typeof TO_CONFIRM_TAB | typeof TO_APPROVE_TAB | typeof TO_CLOSE_TAB, string>
> = {
  [TO_CONFIRM_TAB]: '/commandes/a-constater',
  [TO_APPROVE_TAB]: '/commandes/rattrapages-a-valider',
  [TO_CLOSE_TAB]: '/commandes/a-pointer',
};

/** La largeur de la feuille des filtres ; au téléphone, elle prend l'écran. */
const FILTERS_SHEET_WIDTH = 490;

/**
 * « Règlement en échec », dernier onglet (Hugo, 2026-11-28) : la liste des
 * commandes sous le filtre du règlement refusé, pas une vue du serveur. Le
 * seul cas réel est un pro dont la carte est refusée — sa commande reste
 * passée jusqu'à la clôture et attend un geste ; un particulier refusé part
 * dans « Tentatives abandonnées ».
 */
const PAYMENT_FAILED_TAB = 'payment_failed';

/** Le vide de chaque liste, sans filtre puis avec. */
const EMPTY: Readonly<
  Record<OrderListTab, { readonly bare: FoldTableEmpty; readonly filtered: FoldTableEmpty }>
> = {
  orders: {
    bare: { title: 'Aucune commande', subtitle: "Rien n'a encore été commandé." },
    filtered: {
      title: 'Aucune commande ne correspond',
      subtitle: 'Élargissez la période ou retirez un filtre.',
    },
  },
  to_review: {
    bare: {
      title: 'Rien à vérifier',
      subtitle: 'Toutes les commandes à servir passées par les clients pro ont été vérifiées.',
    },
    filtered: {
      title: 'Aucune commande à vérifier ne correspond',
      subtitle: 'Élargissez la période ou retirez un filtre.',
    },
  },
  abandoned_attempts: {
    bare: {
      title: 'Aucune tentative abandonnée',
      subtitle: "Aucun règlement par carte n'a été abandonné sans avoir été payé.",
    },
    filtered: {
      title: 'Aucune tentative ne correspond',
      subtitle: 'Élargissez la période ou retirez un filtre.',
    },
  },
};

/** Le nom de chaque liste, pour les lecteurs d'écran. */
const CAPTIONS: Readonly<Record<OrderListTab, string>> = {
  orders: 'Toutes les commandes',
  to_review: 'Commandes à vérifier',
  abandoned_attempts: 'Tentatives abandonnées',
};

/** Le numéro de page de l'adresse ; tout ce qui n'est pas un entier ≥ 1 vaut 1. */
function pageOf(raw: string | undefined): number {
  const page = Number(raw);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

/** Les filtres-jours, ceux que porte un `fold-date`. */
type DayKey = 'placedFrom' | 'placedTo' | 'fulfillmentFrom' | 'fulfillmentTo';
/** Les filtres-choix, ceux que porte un `fold-listbox`. */
type ChoiceKey = 'clientele' | 'method' | 'status' | 'paymentStatus';

function sameFilters(left: OrderListFilters, right: OrderListFilters): boolean {
  return (Object.keys(NO_FILTERS) as OrderListFilterKey[]).every((key) => left[key] === right[key]);
}

/**
 * **Toutes les commandes** — pro et particuliers, retrait et livraison, la plus
 * récente en tête (page-commandes.md, lot C2).
 *
 * Le même tableau que l'onglet Commandes d'un compte (`app-orders-table`),
 * élargi au client et au jour de retrait ou de livraison. Les filtres vivent
 * dans l'URL — liés en `input()` par `withComponentInputBinding`, comme un
 * segment de route : l'adresse est la seule source, la page la relit et
 * recharge. Un filtre changé RÉÉCRIT l'adresse (`replaceUrl`) au lieu d'empiler
 * une entrée d'historique par frappe.
 *
 * **La liste se déroule** par tranches de 50 (décidé par Hugo le 2026-12-16) :
 * en approchant du bas, la suivante s'ajoute. `page`, dans l'adresse, dit
 * combien de tranches sont à l'écran (absent = 1), pour qu'un retour depuis le
 * détail retrouve sa liste. Un filtre réécrit l'adresse sans `page` : il repart
 * de la première. Le total vient du serveur, qui ne compte que ce que les
 * filtres laissent passer.
 */
@Component({
  selector: 'app-orders-list-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NewOrderFab,
    NgTemplateOutlet,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDateComponent,
    FoldEmptyStateComponent,
    FoldCheckboxComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldSearchComponent,
    FoldTabPanelComponent,
    OrderDraftsList,
    OpenShopCartsList,
    ToApproveView,
    ToCloseView,
    ToConfirmView,
    FoldTabsComponent,
    OrdersListMasthead,
    OrdersTable,
  ],
  providers: [AdjustmentQueues],
  templateUrl: './orders-list-page.html',
  styleUrl: './orders-list-page.scss',
})
export class OrdersListPage {
  // Les paramètres d'URL, sous les noms mêmes de `GET /admin/orders`.
  readonly view = input<string>();
  /** La donnée de la route d'un onglet de rattrapage : `/commandes/a-constater`… */
  readonly adjustmentsView = input<string>();
  readonly clientele = input<string>();
  readonly method = input<string>();
  readonly status = input<string>();
  readonly paymentStatus = input<string>();
  readonly placedFrom = input<string>();
  readonly placedTo = input<string>();
  readonly fulfillmentFrom = input<string>();
  readonly fulfillmentTo = input<string>();
  readonly q = input<string>();
  /** `shown` : les annulées aussi ; absent, elles sont masquées (le défaut). */
  readonly cancelled = input<string>();
  /** L'ordre de la liste (`?sort=`) ; absent : la plus récente en tête. */
  readonly sort = input<string>();
  /** Le numéro de page, `1` quand il est absent ou illisible. */
  readonly page = input<string>();

  private readonly orders = inject(AdminOrdersService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  /** La couleur de la colonne « Mode » — relue à chaque ouverture, cf. `SitePaletteStore`. */
  protected readonly palette = inject(SitePaletteStore);

  protected readonly filters = computed<OrderListFilters>(
    () =>
      filtersFromParams({
        view: this.view(),
        clientele: this.clientele(),
        method: this.method(),
        status: this.status(),
        paymentStatus: this.paymentStatus(),
        placedFrom: this.placedFrom(),
        placedTo: this.placedTo(),
        fulfillmentFrom: this.fulfillmentFrom(),
        fulfillmentTo: this.fulfillmentTo(),
        q: this.q(),
        cancelled: this.cancelled(),
        sort: this.sort(),
      }),
    { equal: sameFilters },
  );

  protected readonly currentPage = computed(() => pageOf(this.page()));

  /** Le jour de Paris à l'ouverture : le cadrage « aujourd'hui » s'y lit. */
  protected readonly today = parisToday();
  protected readonly scope = computed(() => scopeOf(this.filters(), this.today));
  /**
   * Saisir une commande demande la caisse et la passation, comme la route.
   * Calculé : ouverte directement, la page naît avant que les droits soient lus.
   */
  private readonly permissions = inject(PermissionsStore);
  protected readonly canPlace = computed(
    () => this.permissions.can('b2b_counter:read') && this.permissions.can('b2b_place_order:write'),
  );
  private readonly panels = inject(FoldPanelHostService);

  /**
   * Les statistiques du cadrage : une feuille du bas au téléphone, un panneau
   * à droite ailleurs. Un compte touché rend ses filtres, que la page pose.
   */
  protected async openStats(): Promise<void> {
    const ref = this.panels.open<OrdersStatsPanelData, OrderListFilters>(OrdersStatsPanel, {
      side: this.narrow() ? 'bottom' : 'right',
      width: 'sm',
      data: { scope: this.scope() ?? 'all', today: this.today },
    });
    const filters = await ref.closed;
    if (filters !== undefined) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: filtersToParams(filters),
        replaceUrl: true,
      });
    }
  }

  /** Le choix pro ou particulier, en dialogue centré : la liste reste derrière. */
  protected openNewOrder(): void {
    this.panels.open(NewOrderDialog, {
      side: 'center',
      width: 'sm',
      data: { origin: '/commandes', point: null },
    });
  }

  private readonly alertsApi = inject(AccountAlertRulesService);
  private readonly pointedOrders = inject(PointedOrders);
  /** Les commandes pointées de la page ; `null` : la colonne se tait. */
  protected readonly pointed = signal<ReadonlySet<string> | null>(null);
  /**
   * Les alertes des commandes de la page, sous l'onglet « À vérifier » (V4) ;
   * `null` ailleurs — le tableau n'a alors pas de tiroir.
   */
  protected readonly alerts = signal<ReadonlyMap<string, readonly AccountAlertView[]> | null>(null);
  /** La lecture des alertes a échoué : la liste reste, un encadré le dit. */
  protected readonly alertsFailed = signal(false);
  /** L'alerte dont l'acquittement est en vol. */
  protected readonly acknowledging = signal<string | null>(null);
  protected readonly acknowledgeError = signal<string | null>(null);

  protected readonly state = signal<LoadState>('loading');
  protected readonly rows = signal<readonly AdminOrderRow[]>([]);
  /** Combien de commandes répondent aux filtres, toutes pages confondues. */
  protected readonly total = signal(0);

  protected readonly pageSize = ORDER_LIST_PAGE_SIZE;
  /** La tranche suivante est en vol : ni second appel, ni second clic. */
  protected readonly extending = signal(false);
  /** La tranche suivante a échoué : le défilement n'insiste pas, le bouton reprend. */
  protected readonly extendFailed = signal(false);

  protected readonly ANY = ANY;
  protected readonly clienteleChoices = CLIENTELE_CHOICES;
  protected readonly methodChoices = METHOD_CHOICES;
  protected readonly statusChoices = STATUS_CHOICES;
  protected readonly paymentChoices = PAYMENT_CHOICES;

  /**
   * Un filtre posé EN PLUS du cadrage : sous « aujourd'hui » ou « demain », le
   * jour est le cadrage, pas un filtre à retirer.
   */
  protected readonly filtered = computed(() => {
    const filters = this.filters();
    return this.dayScoped()
      ? hasFilters({ ...filters, fulfillmentFrom: null, fulfillmentTo: null })
      : hasFilters(filters);
  });

  /** Le panneau des filtres, déplié sur mobile et tablette. */
  protected readonly filtersOpen = signal(false);
  /** Les champs des filtres, que la feuille du bas présente au téléphone. */
  private readonly filterFields = viewChild.required<TemplateRef<unknown>>('filterFields');
  /** La feuille des filtres, ouverte au téléphone ; `null` sinon. */
  private filtersSheet: FoldPanelHandle | null = null;

  /**
   * Le bouton filtre. Au téléphone, une feuille du bas, comme « Nouvelle
   * commande » (Hugo, 2026-11-28) ; ailleurs, les champs se déplient
   * dans le bandeau (ils y sont toujours sur grand écran).
   */
  protected toggleFilters(): void {
    if (!this.narrow()) {
      this.filtersOpen.set(!this.filtersOpen());
      return;
    }
    if (this.filtersSheet !== null) {
      this.closeFiltersSheet();
      return;
    }
    this.filtersSheet = this.panels.present({
      templateRef: this.filterFields(),
      title: signal('Filtres').asReadonly(),
      subtitle: computed(() => {
        const count = this.activeCount();
        return count ? `${count} posé${count > 1 ? 's' : ''}` : '';
      }),
      side: 'bottom',
      width: signal(FILTERS_SHEET_WIDTH).asReadonly(),
      onClose: () => this.closeFiltersSheet(),
    });
    this.filtersOpen.set(true);
  }

  private closeFiltersSheet(): void {
    this.filtersSheet?.dismiss();
    this.filtersSheet = null;
    this.filtersOpen.set(false);
  }

  /** Le nombre de filtres posés en plus du cadrage et de la recherche : le bouton l'affiche. */
  protected readonly activeCount = computed(() => {
    const { view, q, ...rest } = this.filters();
    const counted = this.dayScoped()
      ? { ...rest, fulfillmentFrom: null, fulfillmentTo: null }
      : rest;
    return Object.values(counted).filter((value) => value !== null).length;
  });

  /** Aujourd'hui ou demain : le cadrage tient la date, et les champs de dates se taisent. */
  protected readonly dayScoped = computed(() => {
    const scope = this.scope();
    return scope === 'today' || scope === 'tomorrow';
  });

  /** Vérifier : l'onglet, et son compte dans la pastille. */
  protected readonly canReview = this.permissions.can('b2b_order_review:read');
  /** Combien de commandes attendent leur vérification ; `null` tant qu'on ne le sait pas. */
  protected readonly toReviewCount = signal<number | null>(null);
  /**
   * Sur un téléphone, la barre se replie (l'onglet ouvert garde son libellé,
   * les autres ne montrent que leur icône) et « Nouvelle commande » devient
   * un bouton carré « + » sur la ligne du cadrage : quatre libellés et un
   * bouton plein ne tiennent pas sur 375 px.
   */
  protected readonly narrow = narrowViewport();
  protected readonly tabs = computed<readonly FoldTabItem<OrdersPageTab>[]>(() =>
    (this.canReview
      ? TABS.flatMap((tab) =>
          // Commandes, Brouillons, À vérifier, Tentatives abandonnées (Hugo,
          // 2026-11-28) : ce qu'on traite, puis ce qu'on relit.
          tab.key === 'drafts'
            ? [tab, { ...TO_REVIEW_TAB, badge: this.toReviewCount() || null }]
            : [tab],
        )
      : TABS
    )
      .map((tab) =>
        tab.key === DRAFTS_TAB
          ? { ...tab, badge: this.draftCount() || null }
          : tab.key === OPEN_CARTS_TAB
            ? { ...tab, badge: this.openCartCount() || null }
            : tab,
      )
      .concat({
        key: PAYMENT_FAILED_TAB,
        label: 'Règlement en échec',
        icon: 'warning',
        badge: this.paymentFailedCount() || null,
      })
      .concat(
        this.queues.visible
          ? [
              {
                key: TO_CONFIRM_TAB,
                label: 'À constater',
                icon: 'package-check',
                badge: this.queues.toConfirm() || null,
              },
              {
                key: TO_APPROVE_TAB,
                label: 'Rattrapages à valider',
                icon: 'check',
                badge: this.queues.toApprove() || null,
              },
            ]
          : [],
      )
      .concat(
        // Sans compte : le lire chiffrerait toutes les factures du cycle à
        // chaque ouverture de la liste.
        this.queues.closable
          ? [{ key: TO_CLOSE_TAB, label: 'À pointer', icon: 'receipt', badge: null }]
          : [],
      ),
  );
  /** Les comptes des onglets de rattrapage. */
  protected readonly queues = inject(AdjustmentQueues);
  /** Les saisies mises de côté ; `null` tant qu'on ne le sait pas. */
  protected readonly draftCount = signal<number | null>(null);
  private readonly drafts = inject(OrderDraftBoardService);
  /** Les paniers pro en cours ; `null` tant qu'on ne le sait pas. */
  protected readonly openCartCount = signal<number | null>(null);
  private readonly openCarts = inject(OpenShopCartsService);
  /** Les commandes au règlement refusé ; `null` tant qu'on ne le sait pas. */
  protected readonly paymentFailedCount = signal<number | null>(null);
  /** L'onglet des brouillons : ni filtres, ni tableau des commandes. */
  protected readonly draftsTab = computed(() => this.view() === DRAFTS_TAB);
  /** L'onglet des paniers en cours : pas plus de filtres que les brouillons. */
  protected readonly openCartsTab = computed(() => this.view() === OPEN_CARTS_TAB);
  /** « À constater » : la table des commandes servies sans retrait constaté. */
  protected readonly toConfirmTab = computed(() => this.adjustmentsView() === TO_CONFIRM_TAB);
  /** « Rattrapages à valider » : les propositions qui attendent leur validation. */
  protected readonly toApproveTab = computed(() => this.adjustmentsView() === TO_APPROVE_TAB);
  /** « À pointer » : les factures du prochain cycle et leurs bons à pointer. */
  protected readonly toCloseTab = computed(() => this.adjustmentsView() === TO_CLOSE_TAB);
  /** Un onglet de rattrapage : la recherche du bandeau, et rien d'autre. */
  protected readonly adjustmentsTab = computed(
    () => this.toConfirmTab() || this.toApproveTab() || this.toCloseTab(),
  );
  /** Le client cherché dans un onglet de rattrapage. */
  protected readonly adjustmentsSearch = computed(() => this.q() ?? '');
  /** Un onglet qui n'est pas une liste de commandes : ni filtres, ni cadrage. */
  protected readonly notOrdersTab = computed(
    () => this.draftsTab() || this.openCartsTab() || this.adjustmentsTab(),
  );
  /** La liste de commandes affichée — celle des filtres, hors brouillons. */
  private readonly listTab = computed<OrderListTab>(() => this.filters().view ?? 'orders');
  protected readonly tab = computed<OrdersPageTab>(() => {
    if (this.draftsTab()) {
      return DRAFTS_TAB;
    }
    if (this.openCartsTab()) {
      return OPEN_CARTS_TAB;
    }
    if (this.toConfirmTab()) {
      return TO_CONFIRM_TAB;
    }
    if (this.toApproveTab()) {
      return TO_APPROVE_TAB;
    }
    if (this.toCloseTab()) {
      return TO_CLOSE_TAB;
    }
    const list = this.listTab();
    return list === 'orders' && this.filters().paymentStatus === 'failed'
      ? PAYMENT_FAILED_TAB
      : list;
  });

  protected readonly caption = computed(() => CAPTIONS[this.listTab()]);

  /** Le vide d'un filtre n'est pas le vide de la maison : il ne dit pas la même chose. */
  protected readonly empty = computed<FoldTableEmpty>(() =>
    // Le cadrage compte : une journée vide n'est pas une maison vide.
    hasFilters(this.filters()) ? EMPTY[this.listTab()].filtered : EMPTY[this.listTab()].bare,
  );

  /**
   * Chaque chargement porte son numéro : une réponse arrivée après qu'un autre
   * filtre a été posé est jetée, sans quoi une recherche lente écraserait la
   * liste de la suivante.
   */
  private generation = 0;

  constructor() {
    // En CAPTURE : un `scroll` ne remonte pas, et au bureau c'est le tableau
    // qui défile, dans le corps.
    effect((onCleanup) => {
      const body = this.body()?.nativeElement;
      const listener = (event: Event): void => this.onScroll(event);
      body?.addEventListener('scroll', listener, { capture: true, passive: true });
      onCleanup(() => body?.removeEventListener('scroll', listener, { capture: true }));
    });
    // La page quittée, sa feuille des filtres ne reste pas ouverte sur la suivante.
    inject(DestroyRef).onDestroy(() => this.closeFiltersSheet());
    void this.palette.refresh();
    void this.countToReview();
    void this.countPaymentFailed();
    void this.countDrafts();
    void this.countOpenCarts();
    void this.queues.refresh();
    effect(() => {
      const filters = this.filters();
      const page = this.currentPage();
      if (this.notOrdersTab()) {
        return;
      }
      untracked(() => void this.load(filters, page));
    });
    // Une commande passée ou changée ailleurs : la page se relit, filtres gardés.
    watchGlobalSubjects(['orders-all'], async () => {
      await Promise.all([
        this.load(this.filters(), this.currentPage(), { quiet: true }),
        this.countToReview(),
        this.countPaymentFailed(),
        this.countDrafts(),
        this.countOpenCarts(),
      ]);
    });
  }

  /**
   * `quiet` : relecture de fond (le veilleur) — la liste reste à l'écran
   * pendant la lecture, et un échec la laisse telle quelle.
   */
  protected async load(
    filters: OrderListFilters = this.filters(),
    page: number = this.currentPage(),
    { quiet = false }: { readonly quiet?: boolean } = {},
  ): Promise<void> {
    const generation = ++this.generation;
    const key = JSON.stringify(filters);
    const held = this.stacked;
    // Ajouter la tranche suivante garde la liste à l'écran, comme une relecture de fond.
    const extending = !quiet && held !== null && held.key === key && held.pages === page - 1;
    const background = (quiet || extending) && this.state() === 'ready';
    if (!background) {
      this.state.set('loading');
    }
    this.extending.set(extending);
    this.extendFailed.set(false);
    try {
      const result = extending
        ? await this.readPage(filters, page)
        : await this.readFirstPages(filters, page);
      if (generation !== this.generation) {
        return;
      }
      const lastPage = Math.max(1, Math.ceil(result.total / ORDER_LIST_PAGE_SIZE));
      // Une adresse gardée après que la liste a rétréci : elle dit de nouveau
      // ce qui est à l'écran.
      if (page > lastPage) {
        this.goToPage(lastPage);
        return;
      }
      const shown = new Set(extending ? this.rows().map((row) => row.id) : []);
      // Une commande passée entre deux lectures décale les tranches : une ligne
      // déjà à l'écran ne s'ajoute pas une seconde fois.
      const added = result.rows.filter((row) => !shown.has(row.id));
      this.rows.set(extending ? [...this.rows(), ...added] : added);
      void this.loadPointed(added, extending);
      this.total.set(result.total);
      this.stacked = { key, pages: page };
      this.restoreScroll();
      if (filters.view === 'to_review') {
        this.toReviewCount.set(result.total);
      }
      this.state.set('ready');
      void this.loadAlerts(filters, this.rows());
    } catch {
      if (generation === this.generation) {
        if (!background) {
          this.state.set('error');
        }
        this.extendFailed.set(extending);
      }
    } finally {
      if (generation === this.generation) {
        this.extending.set(false);
      }
    }
  }

  /** Les commandes pointées des lignes lues ; ajoutées à celles qu'on sait déjà. */
  private async loadPointed(rows: readonly AdminOrderRow[], extending: boolean): Promise<void> {
    const generation = this.generation;
    const pointed = await this.pointedOrders.of(rows);
    if (generation !== this.generation) {
      return;
    }
    const known = extending ? this.pointed() : new Set<string>();
    this.pointed.set(pointed === null || known === null ? null : new Set([...known, ...pointed]));
  }

  /**
   * Le compte de la pastille « À vérifier » : une page d'une ligne, dont seul
   * le total sert. Un échec laisse la pastille vide — l'onglet, lui, reste.
   */
  /** Le compte de la pastille « Brouillons » ; un échec laisse la pastille vide. */
  protected async countDrafts(): Promise<void> {
    try {
      const { rows, missing } = await this.drafts.read();
      // Un compte partiel se lirait comme un total : la pastille reste vide.
      this.draftCount.set(missing.length === 0 ? rows.length : null);
    } catch {
      this.draftCount.set(null);
    }
  }

  /**
   * Le compte de la pastille « Paniers en cours » (Hugo, 2026-12-04) : la
   * liste même de l'onglet, bornée à 200 par le serveur. Un échec laisse la
   * pastille vide.
   */
  protected async countOpenCarts(): Promise<void> {
    try {
      this.openCartCount.set((await this.openCarts.list()).length);
    } catch {
      this.openCartCount.set(null);
    }
  }

  private async countPaymentFailed(): Promise<void> {
    try {
      const result = await this.orders.list({ paymentStatus: 'failed', page: 1, limit: 1 });
      this.paymentFailedCount.set(result.total);
    } catch {
      this.paymentFailedCount.set(null);
    }
  }

  private async countToReview(): Promise<void> {
    if (!this.canReview) {
      return;
    }
    try {
      const result = await this.orders.list({ view: 'to_review', page: 1, limit: 1 });
      this.toReviewCount.set(result.total);
    } catch {
      this.toReviewCount.set(null);
    }
  }

  /** Les alertes de la page, en une lecture — sous l'onglet « À vérifier » seulement. */
  private async loadAlerts(
    filters: OrderListFilters,
    rows: readonly AdminOrderRow[],
  ): Promise<void> {
    if (filters.view !== 'to_review' || rows.length === 0) {
      this.alerts.set(null);
      this.alertsFailed.set(false);
      return;
    }
    const generation = this.generation;
    try {
      const alerts = await inBatches(
        rows.map((row) => row.id),
        (ids) => this.alertsApi.listOrderAlerts(ids),
      );
      if (generation !== this.generation) {
        return;
      }
      const byOrder = new Map<string, AccountAlertView[]>();
      for (const alert of alerts) {
        byOrder.set(alert.orderId, [...(byOrder.get(alert.orderId) ?? []), alert]);
      }
      this.alerts.set(byOrder);
      this.alertsFailed.set(false);
    } catch {
      if (generation === this.generation) {
        this.alerts.set(new Map());
        this.alertsFailed.set(true);
      }
    }
  }

  /** « Acquitter » une alerte du tiroir, puis relire les alertes de la page. */
  protected async acknowledge(alertId: string): Promise<void> {
    this.acknowledging.set(alertId);
    this.acknowledgeError.set(null);
    try {
      await this.alertsApi.acknowledge(alertId);
      await this.loadAlerts(this.filters(), this.rows());
    } catch {
      this.acknowledgeError.set("L'alerte n'a pas pu être acquittée. Réessayez.");
    } finally {
      this.acknowledging.set(null);
    }
  }

  /** Une tranche de la liste. */
  private readPage(filters: OrderListFilters, page: number): Promise<AdminOrdersPage> {
    return this.orders.list({
      ...filtersToQuery(filters),
      page,
      limit: ORDER_LIST_PAGE_SIZE,
    });
  }

  /**
   * Les `pages` premières tranches — un filtre changé, le retour d'une fiche,
   * une relecture de fond —, en lectures aussi grandes que le serveur l'admet.
   * La première dit combien il y en a : une adresse qui en demande trop ne
   * coûte pas une lecture de plus.
   */
  private async readFirstPages(
    filters: OrderListFilters,
    pages: number,
  ): Promise<{ readonly rows: readonly AdminOrderRow[]; readonly total: number }> {
    const wanted = pages * ORDER_LIST_PAGE_SIZE;
    const limit = Math.min(wanted, MAX_READ);
    const read = (page: number): Promise<AdminOrdersPage> =>
      this.orders.list({ ...filtersToQuery(filters), page, limit });
    const first = await read(1);
    const reads = Math.ceil(Math.min(wanted, first.total) / limit);
    const others = await Promise.all(
      Array.from({ length: Math.max(0, reads - 1) }, (_, index) => read(index + 2)),
    );
    return {
      rows: [first, ...others].flatMap((page) => page.rows).slice(0, wanted),
      total: first.total,
    };
  }

  /** Les tranches à l'écran, et sous quels filtres ; `null` avant la première lecture. */
  private stacked: { readonly key: string; readonly pages: number } | null = null;

  /** La tranche suivante, ajoutée sous les autres. */
  protected showMore(): void {
    if (this.extending() || this.remaining() === 0) {
      return;
    }
    const next = (this.stacked?.pages ?? 0) + 1;
    if (next === this.currentPage()) {
      // L'adresse la demandait déjà : la lecture avait échoué, on la reprend.
      void this.load(this.filters(), next);
      return;
    }
    this.goToPage(next);
  }

  /**
   * Le défilement, celui du corps ou celui du tableau : près du bas, la suite
   * se demande. Après un échec, seul le bouton reprend.
   */
  private onScroll(event: Event): void {
    const scroller = event.target;
    if (
      !(scroller instanceof HTMLElement) ||
      this.notOrdersTab() ||
      this.state() !== 'ready' ||
      this.extendFailed()
    ) {
      return;
    }
    if (scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < AHEAD_PX) {
      this.showMore();
    }
  }

  /** Combien il en reste à montrer après les lignes à l'écran. */
  protected readonly remaining = computed(() => Math.max(0, this.total() - this.rows().length));

  /** Le corps qui défile, dont la position se garde le temps d'une fiche. */
  private readonly body = viewChild<ElementRef<HTMLElement>>('body');

  /** Remet le corps où on l'avait laissé en ouvrant une fiche, une fois. */
  private restoreScroll(): void {
    const top = savedListScroll;
    const body = this.body()?.nativeElement;
    if (top === null || body === undefined) {
      return;
    }
    const content = body.firstElementChild;
    if (content === null || typeof ResizeObserver === 'undefined') {
      savedListScroll = null;
      scrollerOf(body).scrollTop = top;
      return;
    }
    // Les cartes se dessinent après la mesure de leur largeur, quand elles
    // veulent : on attend que la liste soit assez haute pour y redescendre,
    // et on renonce au bout d'un délai plutôt que de sauter plus tard.
    const settle = (): void => {
      const scroller = scrollerOf(body);
      if (scroller.scrollHeight - scroller.clientHeight >= top) {
        scroller.scrollTop = top;
        done();
      }
    };
    const observer = new ResizeObserver(settle);
    const timer = setTimeout(() => done(), SCROLL_RESTORE_TIMEOUT_MS);
    const done = (): void => {
      observer.disconnect();
      clearTimeout(timer);
      savedListScroll = null;
    };
    observer.observe(content);
  }

  /** Écrit la page dans l'adresse, filtres conservés ; la page 1 n'y figure pas. */
  protected goToPage(page: number): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { ...filtersToParams(this.filters()), page: page > 1 ? page : null },
      replaceUrl: true,
    });
  }

  protected choice<K extends ChoiceKey>(key: K): Choice<NonNullable<OrderListFilters[K]>> {
    return this.filters()[key] ?? ANY;
  }

  protected setChoice<K extends ChoiceKey>(
    key: K,
    value: Choice<NonNullable<OrderListFilters[K]>>,
  ): void {
    this.apply({ [key]: value === ANY ? null : value });
  }

  protected setDay(key: DayKey, value: string): void {
    this.apply({ [key]: value === '' ? null : value });
  }

  protected setSearch(term: string): void {
    if (this.adjustmentsTab()) {
      // Un onglet de rattrapage n'a pas de filtres de commande : la recherche seule.
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { q: term === '' ? null : term },
        replaceUrl: true,
      });
      return;
    }
    this.apply({ q: term === '' ? null : term });
  }

  /** « Masquer les annulées », cochée par défaut : décochée, l'adresse le dit. */
  protected setHideCancelled(hide: boolean): void {
    this.apply({ cancelled: hide ? null : CANCELLED_SHOWN });
  }

  /** Change de liste ; les filtres suivent, la page repart de la première. */
  protected selectTab(tab: OrdersPageTab): void {
    // Un brouillon repris ou jeté dans l'onglet : la pastille se relit en le quittant.
    if (this.tab() === DRAFTS_TAB) {
      void this.countDrafts();
    }
    if (tab === TO_CONFIRM_TAB || tab === TO_APPROVE_TAB || tab === TO_CLOSE_TAB) {
      void this.router.navigate([ADJUSTMENTS_PATHS[tab]], { replaceUrl: true });
      return;
    }
    if (tab === DRAFTS_TAB || tab === OPEN_CARTS_TAB) {
      void this.router.navigate(['/commandes'], { queryParams: { view: tab }, replaceUrl: true });
      return;
    }
    if (tab === PAYMENT_FAILED_TAB) {
      this.apply({ view: null, paymentStatus: 'failed' });
      return;
    }
    // Quitter « Règlement en échec » retire son filtre : il n'en reste rien ailleurs.
    const leaving = this.tab() === PAYMENT_FAILED_TAB ? { paymentStatus: null } : {};
    this.apply({ ...leaving, view: tab === 'orders' ? null : tab });
  }

  /** Le cadrage réécrit les bornes du jour de service ; le reste des filtres tient. */
  protected selectScope(scope: OrdersScope): void {
    this.apply(scopeDays(scope, this.today));
  }

  /** L'ordre des en-têtes, lu dans l'adresse. */
  protected readonly tableSort = computed(() => tableSortOf(this.filters().sort));

  /** Un en-tête cliqué : l'ordre va dans l'adresse, et la liste repart de la page 1. */
  protected onSort(sort: AdminOrderSort): void {
    this.apply({ sort: sort === 'placed_desc' ? null : sort });
  }

  /** Les filtres tombent ; l'onglet reste. */
  protected clearFilters(): void {
    const { view, fulfillmentFrom, fulfillmentTo, sort } = this.filters();
    this.apply(
      this.dayScoped()
        ? { ...NO_FILTERS, view, sort, fulfillmentFrom, fulfillmentTo }
        : { ...NO_FILTERS, view, sort },
    );
  }

  /**
   * Écrit les filtres dans l'adresse ; la page se recharge en la relisant.
   * Sans `page` : un autre filtre, c'est repartir de la première.
   */
  private apply(change: Partial<OrderListFilters>): void {
    // Toujours vers `/commandes` : depuis un onglet de rattrapage, un filtre de
    // commande ramène à la liste.
    void this.router.navigate(['/commandes'], {
      queryParams: filtersToParams({ ...this.filters(), ...change }),
      replaceUrl: true,
    });
  }

  /**
   * Ouvrir une commande, en disant au détail qu'on vient d'ICI : son retour
   * revient alors en arrière dans l'historique, sur cette adresse et ses
   * filtres, au lieu d'une liste remise à zéro.
   */
  protected openOrder(row: AdminOrderRow): void {
    const body = this.body()?.nativeElement;
    savedListScroll = body === undefined ? null : scrollerOf(body).scrollTop;
    void this.router.navigate(['/commandes', row.id], { state: { [FROM_ORDER_LIST]: true } });
  }
}
