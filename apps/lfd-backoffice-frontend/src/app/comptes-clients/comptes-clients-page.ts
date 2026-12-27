import { CompanyCell } from '../shared/company-cell/company-cell';
import {
  ChangeDetectionStrategy,
  Component,
  TemplateRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldDataTableRowCardDirective,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldPaginatorComponent,
  FoldSearchComponent,
  FoldStatusBadgeComponent,
  FoldViewToggleComponent,
  type FoldPaginatorLabels,
  type FoldTableColumn,
  type FoldTableEmpty,
  type FoldViewToggleOption,
  FoldPanelHostService,
} from 'fold-ng';

import { providePageHeader } from '../commercial/page-header.store';
import { PendingAlertsService } from '../shared/alerts/pending-alerts.service';
import { PortfolioBar } from './portfolio-bar/portfolio-bar';
import { warningCards } from './warnings-gallery/warnings-gallery.model';
import { WarningsPanel, type WarningsPanelData } from './warnings-panel/warnings-panel';
import { SubAccountBadge } from './sub-account-badge/sub-account-badge';
import { KbisCell } from './kbis-cell/kbis-cell';
import { SiretCell } from '../shared/siret-cell/siret-cell';
import { CsvExportButton } from '../shared/download/csv-export-button/csv-export-button';
import { parisToday } from '../shared/paris-today';
import { SelfSignupPipeline } from './self-signup-pipeline/self-signup-pipeline';
import { PortfolioMetricsService } from './portfolio-metrics.service';
import { AdminCompaniesService } from './admin-companies.service';
import { COMPANY_LIST_MAX_AGE_MS, CompanyListStore } from './company-cache/company-list.store';
import { watchCompanySubjects } from './company-cache/company-subjects';
import { STATUS_LABELS, type AdminCompany, type CompanyStatus } from './admin-company';
import type { PortfolioMetricsView } from '@lfd/backoffice-contracts';

import { informationTabParams } from '../fiche-client/informations/information-tabs';
import { matchesCompanySearch } from './company-search';
import { companyGroups, flatGroups, type CompanyGroup } from './company-tree';
import { companyDisplayName } from '@lfd/contracts';

type LoadState = 'loading' | 'ready' | 'error';

/** Combien de clients par page par défaut — la première option du sélecteur. */
const PAGE_SIZES: readonly number[] = [25, 50, 100];

/** Le paginator parle anglais par défaut ; cet écran, non. */
const PAGINATOR_LABELS: FoldPaginatorLabels = {
  pageSize: 'Clients par page',
  perPage: 'par page',
  nav: 'Pagination des clients',
  previous: 'Page précédente',
  next: 'Page suivante',
  empty: 'Aucun client',
  page: (page) => `Page ${page}`,
  range: (start, end, total) => `${start}–${end} sur ${total}`,
};

/**
 * Valeur du filtre : un statut, `all` pour la vue d'ensemble, ou `self_signup`
 * — le pipeline des pros inscrits seuls (plan auto-acquisition pro, P1), qui a
 * son propre tableau —, ou `archived` : les comptes supprimés, que le serveur
 * écarte de la liste par défaut et rend sur une lecture à part —, ou
 * `means_to_confirm` : au compte, sans que personne ait dit comment ils règlent.
 */
type FilterValue = 'all' | CompanyStatus | 'means_to_confirm' | 'self_signup' | 'archived';

/** Ordre des statuts dans le filtre — `all` en tête, l'actionnable (`pending`) en 2ᵉ. */
const FILTER_ORDER: readonly FilterValue[] = [
  'all',
  'pending',
  'active',
  'suspended',
  'terminated',
  'means_to_confirm',
  'self_signup',
  'archived',
];

/**
 * Place dans la hiérarchie : tous, les comptes principaux (ceux qui ont au
 * moins un sous-compte), ou les sous-comptes. Orthogonal au statut : un
 * sous-compte suspendu reste un sous-compte.
 */
type HierarchyValue = 'all' | 'principal' | 'sub';

const HIERARCHY_ORDER: readonly HierarchyValue[] = ['all', 'principal', 'sub'];

function isHierarchyValue(value: string): value is HierarchyValue {
  return (HIERARCHY_ORDER as readonly string[]).includes(value);
}

/** Vrai si la chaîne est une valeur de filtre connue (garde l'événement du toggle). */
function isFilterValue(value: string): value is FilterValue {
  return (FILTER_ORDER as readonly string[]).includes(value);
}

/** Le paramètre d'adresse qui porte la recherche. */
const SEARCH_PARAM = 'q';

/**
 * Onglet **Comptes clients** (commercial) : la liste cross-tenant des sociétés,
 * lue depuis `GET /admin/companies`, présentée dans une **fold data-table**.
 *
 * Un seul jeu de données, filtré par un **segment** (`fold-view-toggle`) plutôt
 * que par des pages séparées : les colonnes sont identiques d'un statut à
 * l'autre, la recherche/tri restent partagés. Les `pending` se lisent en **deux
 * files distinctes au premier coup d'œil** — *à vérifier* (dossier auto-rempli)
 * vs *assistance* (le client a demandé un rappel, support ouvert) — via un badge
 * dédié en tête et dans la colonne Statut. Tri et fiche détail viennent ensuite
 * (cf. admin-commercial-comptes-clients.md).
 */
@Component({
  selector: 'app-comptes-clients-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CompanyCell,
    CsvExportButton,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldDataTableComponent,
    FoldDataTableCellDirective,
    KbisCell,
    SiretCell,
    FoldDataTableRowCardDirective,
    FoldSearchComponent,
    FoldStatusBadgeComponent,
    FoldViewToggleComponent,
    FoldPaginatorComponent,
    PortfolioBar,
    SubAccountBadge,
    SelfSignupPipeline,
    RouterLink,
    FoldEmptyStateComponent,
    FoldIconComponent,
  ],
  templateUrl: './comptes-clients-page.html',
  styleUrl: './comptes-clients-page.scss',
})
export class ComptesClientsPage {
  /**
   * Les files et l'action principale, écrites dans CE gabarit et posées dans
   * l'en-tête de la coquille commerciale.
   *
   * Un `TemplateRef` plutôt que des données : les deux pastilles dépendent de
   * signaux d'ici, et les décrire en objets aurait obligé la coquille à savoir
   * ce qu'est une file d'activation.
   */
  private readonly actionsTemplate = viewChild<TemplateRef<unknown>>('actions');
  private readonly figuresTemplate = viewChild<TemplateRef<unknown>>('figures');
  /** `undefined` avant résolution du `viewChild` ; le magasin, lui, parle en `null`. */
  private readonly headerActions = computed<TemplateRef<unknown> | null>(
    () => this.actionsTemplate() ?? null,
  );
  private readonly headerFigures = computed<TemplateRef<unknown> | null>(
    () => this.figuresTemplate() ?? null,
  );

  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly service = inject(CompanyListStore);
  private readonly api = inject(AdminCompaniesService);
  private readonly alerts = inject(PendingAlertsService);
  private readonly portfolio = inject(PortfolioMetricsService);
  private readonly panels = inject(FoldPanelHostService);

  protected readonly state = signal<LoadState>('loading');
  protected readonly companies = signal<readonly AdminCompany[]>([]);
  /** Les comptes supprimés — lus seulement quand le segment « Supprimés » est choisi. */
  private readonly archived = signal<readonly AdminCompany[]>([]);

  /**
   * L'instant qui date les avertissements, figé au chargement de l'écran.
   *
   * Pas un `new Date()` dans le rendu : un âge qui se recalcule à chaque
   * détection de changement rendrait la galerie non déterministe — et son test
   * dépendant du jour où on le lance.
   */
  protected readonly loadedAt = signal(new Date());
  protected readonly filter = signal<FilterValue>('all');
  protected readonly hierarchy = signal<HierarchyValue>('all');
  /**
   * Le terme cherché — société, SIRET, ou propriétaire de l'espace. Il vit
   * aussi dans l'adresse (`?q=`, décidé par Hugo le 2026-12-10) : revenir d'une
   * fiche, recharger ou partager le lien retrouve la même liste.
   */
  protected readonly search = signal(
    this.route.snapshot.queryParamMap.get(SEARCH_PARAM)?.trim() ?? '',
  );
  /**
   * Les alertes qui attendent, par société. Vide tant qu'on ne sait pas — et
   * vide aussi si la lecture échoue : la pastille est un **rappel**, pas la
   * liste. La faire échouer avec elle priverait le commercial de son écran de
   * travail pour une décoration.
   */
  protected readonly pendingAlerts = signal<Readonly<Record<string, number>>>({});
  /** L'état du portefeuille — `null` tant qu'on ne sait pas, et si la lecture échoue. */
  protected readonly metrics = signal<PortfolioMetricsView | null>(null);

  /**
   * Les comptes dont le moyen de paiement reste à confirmer ; `null` tant qu'on ne
   * sait pas, et si la lecture échoue — le filtre le dit, il n'affiche pas « aucun ».
   */
  private readonly meansToConfirm = signal<ReadonlySet<string> | null>(null);

  protected readonly exportCsv = (): Promise<Blob> => this.api.exportCsv();

  protected readonly paginatorLabels = PAGINATOR_LABELS;
  protected readonly pageSizes = PAGE_SIZES;
  protected readonly page = signal(1);
  protected readonly pageSize = signal(PAGE_SIZES[0] ?? 25);

  /** Le jour de l'écran, une fois : repère de l'âge des extraits KBIS. */
  protected readonly today = parisToday();

  /** Colonnes de la data-table — chaque `key` a son `<ng-template foldCell>`. */
  protected readonly columns: readonly FoldTableColumn[] = [
    // La société d'abord : la table se range par enseigne, et c'est elle qui
    // porte le retrait des sous-comptes.
    { key: 'raisonSociale', label: 'Société' },
    { key: 'reference', label: 'Référence', width: '8rem' },
    { key: 'siret', label: 'SIRET', width: '11rem' },
    { key: 'status', label: 'Statut', width: '8rem' },
    { key: 'kbis', label: 'KBIS', width: '7rem' },
    { key: 'contact', label: 'Contact' },
    { key: 'owner', label: 'Espace client' },
    { key: 'createdAt', label: 'Créé le', width: '7rem', align: 'right' },
  ];

  /** Segments du filtre, dans l'ordre de `FILTER_ORDER` ; le moyen à confirmer dit combien. */
  protected readonly segments = computed<readonly FoldViewToggleOption[]>(() => [
    { value: 'all', label: 'Tous' },
    { value: 'pending', label: 'En attente' },
    { value: 'active', label: 'Actif' },
    { value: 'suspended', label: 'Suspendu' },
    { value: 'terminated', label: 'Résilié' },
    { value: 'means_to_confirm', label: this.meansLabel() },
    { value: 'self_signup', label: 'Inscrit seul · dossier incomplet' },
    { value: 'archived', label: 'Supprimés' },
  ]);

  private readonly meansLabel = computed(() => {
    const count = this.meansToConfirm()?.size ?? 0;
    return count === 0 ? 'Moyen à confirmer' : `Moyen à confirmer · ${count}`;
  });

  /** Segments du filtre de hiérarchie — dans l'ordre de `HIERARCHY_ORDER`. */
  protected readonly hierarchySegments: readonly FoldViewToggleOption[] = [
    { value: 'all', label: 'Tous' },
    { value: 'principal', label: 'Principaux' },
    { value: 'sub', label: 'Sous-comptes' },
  ];

  /**
   * Les comptes qui ont au moins un sous-compte. Lu dans la liste elle-même :
   * chaque sous-compte y porte son `parent`, et la liste est chargée entière.
   */
  private readonly subAccountCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const company of this.companies()) {
      if (company.parent !== null) {
        counts.set(company.parent.id, (counts.get(company.parent.id) ?? 0) + 1);
      }
    }
    return counts;
  });

  private readonly principalIds = computed(() => new Set(this.subAccountCounts().keys()));

  /** Combien de sous-comptes ce compte porte — `0` s'il n'est pas un principal. */
  protected subAccountsOf(company: AdminCompany): number {
    return this.subAccountCounts().get(company.id) ?? 0;
  }

  /**
   * Une société `pending` qui a **demandé de l'assistance** (support ouvert) —
   * à rappeler, distinct de la simple attente de vérification des pièces.
   */
  protected isAssistance(company: AdminCompany): boolean {
    return company.status === 'pending' && company.hasOpenSupportRequest;
  }

  /** `pending` **sans** demande d'assistance : dossier auto-rempli à vérifier. */
  protected readonly awaitingActivationCount = computed(
    () => this.companies().filter((c) => c.status === 'pending' && !c.hasOpenSupportRequest).length,
  );

  /** `pending` **avec** demande d'assistance ouverte : le client veut un rappel. */
  protected readonly assistanceCount = computed(
    () => this.companies().filter((c) => this.isAssistance(c)).length,
  );

  /**
   * Sociétés du statut sélectionné **et** répondant à la recherche.
   *
   * La recherche s'applique APRÈS le statut, pas à sa place : les deux répondent
   * à des questions différentes (« où en est ce dossier ? » vs « où est ce
   * client ? »), et les fusionner ferait disparaître des résultats sans qu'on
   * comprenne pourquoi. Le compteur de résultats le dit quand la recherche mord.
   */
  protected readonly filtered = computed<readonly AdminCompany[]>(() => {
    const current = this.filter();
    const term = this.search();
    const all = current === 'archived' ? this.archived() : this.companies();
    const byStatus =
      current === 'all' || current === 'archived'
        ? all
        : all.filter((company) =>
            current === 'self_signup'
              ? company.status === 'pending' && company.declaredVia === 'self'
              : current === 'means_to_confirm'
                ? (this.meansToConfirm()?.has(company.id) ?? false)
                : company.status === current,
          );
    const byPlace = byStatus.filter((company) => this.inHierarchy(company));
    return term === '' ? byPlace : byPlace.filter((company) => matchesCompanySearch(company, term));
  });

  /**
   * Toutes les sociétés qui répondent à la recherche, sans filtre de statut :
   * le pipeline des inscrits seuls compte aussi les activées dans son entonnoir.
   */
  protected readonly searched = computed<readonly AdminCompany[]>(() => {
    const term = this.search();
    const all = this.companies();
    return term === '' ? all : all.filter((company) => matchesCompanySearch(company, term));
  });

  /**
   * Les clients à montrer, par ordre alphabétique d'enseigne, chacun avec ses
   * sous-comptes. « Sous-comptes » demande une liste de sites : elle reste à
   * plat, chaque ligne nommant son principal.
   */
  protected readonly groups = computed<readonly CompanyGroup[]>(() =>
    this.hierarchy() === 'sub'
      ? flatGroups(this.filtered())
      : companyGroups(this.filtered(), this.companies()),
  );

  /** Les principaux repliés à la main ; vide : tout est déplié (décidé par Hugo le 2026-12-27). */
  private readonly collapsed = signal<ReadonlySet<string>>(new Set());

  /** Filtrer ou chercher ouvre tout : un résultat caché dans un groupe replié se croirait absent. */
  private readonly narrowed = computed(() => this.searching() || this.filter() !== 'all');

  private readonly pagedGroups = computed<readonly CompanyGroup[]>(() => {
    const size = this.pageSize();
    const start = (this.clampedPage() - 1) * size;
    return this.groups().slice(start, start + size);
  });

  /**
   * Les lignes affichées. La pagination compte des CLIENTS, dans le résultat
   * filtré : un groupe tient entier sur sa page, quitte à l'allonger.
   */
  protected readonly paged = computed<readonly AdminCompany[]>(() =>
    this.pagedGroups().flatMap((group) =>
      this.isCollapsed(group.company) ? [group.company] : [group.company, ...group.subAccounts],
    ),
  );

  private readonly groupsById = computed(
    () => new Map(this.pagedGroups().map((group) => [group.company.id, group])),
  );

  /** Rangé sous son principal, donc en retrait. */
  protected isNested(company: AdminCompany): boolean {
    return company.parent !== null && !this.groupsById().has(company.id);
  }

  /** Un principal hors du filtre, montré pour situer ses sous-comptes. */
  protected isContextOnly(company: AdminCompany): boolean {
    return this.groupsById().get(company.id)?.contextOnly === true;
  }

  /** Porte-t-il des lignes à replier ? Pas sous un filtre, qui garde tout ouvert. */
  protected isFoldable(company: AdminCompany): boolean {
    return !this.narrowed() && (this.groupsById().get(company.id)?.subAccounts.length ?? 0) > 0;
  }

  protected isCollapsed(company: AdminCompany): boolean {
    return !this.narrowed() && this.collapsed().has(company.id);
  }

  protected toggleGroup(company: AdminCompany): void {
    this.collapsed.update((current) => {
      const next = new Set(current);
      if (!next.delete(company.id)) {
        next.add(company.id);
      }
      return next;
    });
  }

  protected toggleLabel(company: AdminCompany): string {
    const verb = this.isCollapsed(company) ? 'Afficher' : 'Masquer';
    return `${verb} les sous-comptes de ${this.displayName(company)}`;
  }

  /** Les alertes que cache un groupe replié — `0` quand ses lignes les montrent. */
  protected hiddenAlertsOf(company: AdminCompany): number {
    if (!this.isCollapsed(company)) {
      return 0;
    }
    const hidden = this.groupsById().get(company.id)?.subAccounts ?? [];
    return hidden.reduce((total, site) => total + this.pendingAlertsOf(site), 0);
  }

  /**
   * La page réellement rendue. Filtrer réduit la liste sous la page courante :
   * sans ce recalage, on se retrouverait devant une page vide, sans comprendre
   * que le contenu est plus haut.
   */
  protected readonly clampedPage = computed(() => {
    const pages = Math.max(1, Math.ceil(this.groups().length / this.pageSize()));
    return Math.min(this.page(), pages);
  });

  /** Y a-t-il une recherche en cours ? Décide de l'état vide et du compteur. */
  protected readonly searching = computed(() => this.search() !== '');

  /**
   * Combien de comptes le filtre ou la recherche a retenus, les sous-comptes à
   * part : un site n'est pas un client de plus. `null` sans filtre — l'état du
   * portefeuille, en tête, le dit déjà.
   */
  protected readonly resultSummary = computed<string | null>(() => {
    const whole = this.filter() === 'all' || this.filter() === 'self_signup';
    if (whole && this.hierarchy() === 'all' && !this.searching()) {
      return null;
    }
    const subs = this.filtered().filter((company) => company.parent !== null).length;
    const accounts = this.filtered().length - subs;
    const parts = [
      ...(accounts > 0 || subs === 0 ? [`${accounts} compte${accounts > 1 ? 's' : ''}`] : []),
      ...(subs > 0 ? [`${subs} sous-compte${subs > 1 ? 's' : ''}`] : []),
    ].join(' · ');
    return this.searching() ? `${parts} pour « ${this.search()} »` : parts;
  });

  /** Message d'état vide, contextualisé au segment actif — ou à la recherche. */
  protected readonly emptyState = computed<FoldTableEmpty>(() => {
    if (this.searching()) {
      return {
        title: `Aucun résultat pour « ${this.search()} »`,
        subtitle: 'La recherche porte sur la société, le SIRET et le propriétaire de l’espace.',
      };
    }
    if (this.hierarchy() !== 'all') {
      const label = this.hierarchy() === 'sub' ? 'sous-compte' : 'compte principal';
      return {
        title: `Aucun ${label} pour ce filtre`,
        subtitle: 'Change de filtre pour voir les autres.',
      };
    }
    const current = this.filter();
    if (current === 'all') {
      return { title: 'Aucune société', subtitle: 'Aucun compte client pour le moment.' };
    }
    if (current === 'means_to_confirm') {
      return this.meansToConfirm() === null
        ? {
            title: 'Les moyens à confirmer n’ont pas pu être lus',
            subtitle: 'Rechargez la page pour réessayer.',
          }
        : {
            title: 'Aucun moyen de paiement à confirmer',
            subtitle: 'Chaque client au compte a un moyen choisi, ou un mandat signé.',
          };
    }
    const label = this.segments().find((segment) => segment.value === current)?.label ?? '';
    return {
      title: `Aucun compte « ${label} »`,
      subtitle: 'Change de filtre pour voir les autres.',
    };
  });

  /**
   * Le nom sous lequel une société se reconnaît — son enseigne, à défaut sa
   * raison sociale. C'est ce que le commercial cherche des yeux ; la
   * dénomination du greffe ne lui dit rien.
   */
  protected readonly displayName = companyDisplayName;

  /**
   * Un sous-compte qui suit la facturation de son principal n'a ni SIRET ni
   * KBIS à fournir (sous-comptes §2.1 bis) : ses deux cases disent « non
   * concerné ».
   */
  /**
   * Ce que dit la case « Espace client » sans propriétaire propre. Les membres
   * du principal ont un rôle sur ses sous-comptes (sous-comptes, rôle
   * effectif) : « Aucun » ferait croire à un site que personne n'atteint.
   */
  protected readonly ownerAbsence = (company: AdminCompany): string =>
    company.parent === null ? 'Aucun' : 'Via le principal';

  protected readonly legalIdentityCarried = (company: AdminCompany): boolean =>
    company.legalIdentityCarriedByParent === true;

  /** Identité stable d'une ligne pour la data-table. */
  protected readonly rowKey = (company: AdminCompany): string => company.id;

  /**
   * Ouvre la fiche du compte — appelée par `(rowClick)` de fold.
   *
   * La cible est la LIGNE, plus la référence : on ouvre un compte pour le
   * travailler, et faire viser huit caractères pour ça demandait de savoir
   * d'avance où cliquer. La référence redevient ce qu'elle est, un identifiant
   * qu'on lit et qu'on dicte.
   *
   * Les deux destinations qui ne sont PAS la fiche (la pastille d'alertes, en
   * table comme en carte) arrêtent la remontée du clic dans le gabarit : fold
   * n'exclut les contrôles internes qu'au clavier, pas à la souris.
   */
  protected open(company: AdminCompany): void {
    // Venu confirmer un moyen : la fiche s'ouvre là où il se choisit.
    if (this.filter() === 'means_to_confirm') {
      void this.router.navigate(['/comptes-clients', company.id, 'informations'], {
        queryParams: informationTabParams('billing'),
      });
      return;
    }
    void this.router.navigate(['/comptes-clients', company.id]);
  }

  constructor() {
    providePageHeader({ actions: this.headerActions, figures: this.headerFigures });
    void this.load();
    // Un autre poste a touché un compte : la liste se relit sans démonter l'écran.
    watchCompanySubjects(['companies'], () => this.load({ quiet: true }));
  }

  /**
   * `quiet` : relecture de fond (le veilleur) — la liste reste à l'écran
   * pendant la lecture, et un échec la laisse telle quelle.
   */
  protected async load({ quiet = false }: { readonly quiet?: boolean } = {}): Promise<void> {
    const background = quiet && this.state() === 'ready';
    if (!background) {
      this.state.set('loading');
    }
    // Les deux lectures partent ENSEMBLE : la seconde ne dépend pas de la
    // première, et les enchaîner doublerait l'attente avant le premier pixel.
    const alerts = this.alerts.counts().catch(() => ({}));
    // Comme la pastille : la barre de tête est une lecture de contexte, pas la
    // liste. Son échec ne doit pas emporter l'écran de travail.
    const metrics = this.portfolio.load().catch(() => null);
    // Même raison : un filtre de moins, pas l'écran de moins.
    const means = this.api.meansToConfirm().catch(() => null);
    try {
      // La copie de la session sert, sauf écriture depuis ou plus de cinq minutes.
      this.companies.set(await this.service.list({ maxAgeMs: COMPANY_LIST_MAX_AGE_MS }));
      // Les supprimés ne sont pas dans la copie de session : relus à chaque fois.
      if (this.filter() === 'archived') {
        this.archived.set(await this.api.listArchived());
      }
      this.state.set('ready');
    } catch {
      if (!background) {
        this.state.set('error');
      }
    }
    this.pendingAlerts.set(await alerts);
    this.metrics.set(await metrics);
    const toConfirm = await means;
    this.meansToConfirm.set(
      toConfirm === null ? null : new Set(toConfirm.map((payer) => payer.companyId)),
    );
  }

  /** Combien d'alertes attendent sur ce compte — `0` s'il n'y en a aucune. */
  protected pendingAlertsOf(company: AdminCompany): number {
    return this.pendingAlerts()[company.id] ?? 0;
  }

  /** Applique le segment choisi (ignore une valeur inconnue). */
  protected onFilterChange(value: string): void {
    if (isFilterValue(value)) {
      this.filter.set(value);
      this.page.set(1);
      if (value === 'archived') {
        void this.load();
      }
    }
  }

  /** Applique le filtre de hiérarchie (ignore une valeur inconnue). */
  protected onHierarchyChange(value: string): void {
    if (isHierarchyValue(value)) {
      this.hierarchy.set(value);
      this.page.set(1);
    }
  }

  private inHierarchy(company: AdminCompany): boolean {
    switch (this.hierarchy()) {
      case 'all':
        return true;
      case 'principal':
        return this.principalIds().has(company.id);
      case 'sub':
        return company.parent !== null;
    }
  }

  /** Ce qui appelle un geste — le compte du bouton « À traiter ». */
  protected readonly warningCount = computed(
    () => warningCards(this.companies(), this.loadedAt()).length,
  );

  /** Ouvre « À traiter » dans un panneau à droite. */
  protected openWarnings(): void {
    const data: WarningsPanelData = { companies: this.companies(), now: this.loadedAt() };
    this.panels.open<WarningsPanelData>(WarningsPanel, { data });
  }

  /** Chercher, c'est repartir du début : la page 3 d'un autre résultat n'a pas de sens. */
  protected onSearchChange(term: string): void {
    this.search.set(term);
    this.page.set(1);
    // `replaceUrl` : une frappe n'est pas une étape de l'historique, « Retour »
    // ramène à l'écran d'avant, pas à la lettre d'avant.
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [SEARCH_PARAM]: term.trim() === '' ? null : term },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected onPageSizeChange(size: number): void {
    this.pageSize.set(size);
    this.page.set(1);
  }

  /** Libellé FR du statut d'une société. */
  protected statusLabel(company: AdminCompany): string {
    return STATUS_LABELS[company.status];
  }

  /** Nom lisible du propriétaire de l'espace, ou `null` s'il n'y en a pas. */
  protected ownerName(company: AdminCompany): string | null {
    const owner = company.owner;
    if (owner === null) {
      return null;
    }
    const full = `${owner.firstName} ${owner.lastName}`.trim();
    return full === '' ? owner.email : full;
  }

  /** Nom lisible du contact principal, ou `—` si vide. */
  protected contactName(company: AdminCompany): string {
    const full = `${company.primaryContact.firstName} ${company.primaryContact.lastName}`.trim();
    return full === '' ? '—' : full;
  }

  /** Date de création formatée (jj/mm/aaaa). */
  protected formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString('fr-FR');
  }
}
