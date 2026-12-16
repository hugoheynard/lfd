import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import type {
  FolieShopStockCountStatus,
  FolieShopStockCountSummaryView,
  FolieShopStockLocationView,
} from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  FoldTabPanelComponent,
  FoldTabsComponent,
  type FoldTabItem,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { factWhen } from '../../../../shared/journal/units';
import { StockLocationsService } from '../../data/stock-locations.service';
import { readingsLabel } from '../../scan/data/scan-reading';
import { ScanSessions } from '../../scan/data/scan-sessions.service';
import { StockTabs } from '../../stock-tabs/stock-tabs';
import { countSessionId } from '../data/count-desk';
import { COUNT_SCOPE_LABELS } from '../data/count-words';
import { StockCountsService } from '../data/stock-counts.service';
import { OpenCountPanel, type OpenCountPanelData } from '../open-count-panel/open-count-panel';

type Row = FolieShopStockCountSummaryView;

const TABS: readonly FoldTabItem<FolieShopStockCountStatus>[] = [
  { key: 'counting', label: 'En cours' },
  { key: 'pending_approval', label: 'À approuver' },
  { key: 'validated', label: 'Validés' },
  { key: 'cancelled', label: 'Abandonnés' },
];

const EMPTY: Readonly<
  Record<FolieShopStockCountStatus, { readonly title: string; readonly text: string }>
> = {
  counting: {
    title: 'Aucun inventaire en cours',
    text: 'Ouvrez-en un pour vérifier que le stock dit vrai.',
  },
  pending_approval: {
    title: 'Rien à approuver',
    text: 'Un inventaire terminé paraît ici quand son écart demande une deuxième personne.',
  },
  validated: {
    title: 'Aucun inventaire validé',
    text: 'Un inventaire validé a corrigé le stock.',
  },
  cancelled: {
    title: 'Aucun inventaire abandonné',
    text: 'Un inventaire abandonné n’a rien corrigé.',
  },
};

/**
 * **Les inventaires** (`documentation/folie-shop/plan-stock.md`, § 5.8), par
 * état ; ceux dont des lectures attendent sur ce poste le disent.
 *
 * À l'ouverture : **2 appels** (les inventaires en cours, les emplacements), 1
 * de plus par onglet. L'API rend les 200 plus récents.
 */
@Component({
  selector: 'app-counts-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    StockTabs,
  ],
  templateUrl: './counts-page.html',
  styleUrl: './counts-page.scss',
})
export class CountsPage {
  private readonly api = inject(StockCountsService);
  private readonly locationsApi = inject(StockLocationsService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);
  private readonly sessions = inject(ScanSessions);

  protected readonly tabs = TABS;
  protected readonly columns: readonly FoldTableColumn<Row>[] = [
    { key: 'reference', label: 'Inventaire' },
    { key: 'location', label: 'Emplacement', value: (row) => row.location.name },
    { key: 'scope', label: 'Ce qu’on compte', value: (row) => COUNT_SCOPE_LABELS[row.scope] },
    {
      key: 'progress',
      label: 'Lignes comptées',
      numeric: true,
      value: (row) => `${String(row.countedLines)} sur ${String(row.lines)}`,
    },
    { key: 'opened', label: 'Ouvert le', value: (row) => factWhen(row.openedAt) },
  ];
  protected readonly rowKey = (row: Row): string => row.id;

  readonly tab = signal<FolieShopStockCountStatus>('counting');
  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly counts = signal<readonly Row[]>([]);
  /** `null` : pas encore lus, ou illisibles ; sans eux, rien ne s'ouvre. */
  protected readonly locations = signal<readonly FolieShopStockLocationView[] | null>(null);
  protected readonly locationsFailed = signal(false);
  private readonly waiting = signal<ReadonlyMap<string, number>>(new Map());
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_stock:write'));
  protected readonly empty = computed(() => EMPTY[this.tab()]);
  /** Le numéro de la dernière lecture : une réponse en retard ne remplace pas la bonne. */
  private reading = 0;

  constructor() {
    void this.loadLocations();
    void this.sessions.waitingCounts().then(
      (counts) => this.waiting.set(counts),
      // La file illisible se dira à l'ouverture de l'inventaire : la liste reste utile.
      () => undefined,
    );
    effect(() => {
      const tab = this.tab();
      untracked(() => void this.load(tab));
    });
  }

  async reload(): Promise<void> {
    await this.load(this.tab());
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected countOf(row: Row): Row {
    return row;
  }

  protected waitingOf({ id }: Row): string | null {
    const count = this.waiting().get(countSessionId(id)) ?? 0;
    return count === 0 ? null : `${readingsLabel(count)} à envoyer de ce poste`;
  }

  async openNew(): Promise<void> {
    const locations = this.locations();
    if (locations === null) {
      return;
    }
    const id = await this.panels.open<OpenCountPanelData, string>(OpenCountPanel, {
      data: { locations },
    }).closed;
    if (id !== undefined) {
      this.open(id);
    }
  }

  open(id: string): void {
    void this.router.navigate(['/folie-shop/stock/inventaires', id]);
  }

  async loadLocations(): Promise<void> {
    this.locationsFailed.set(false);
    try {
      this.locations.set(await this.locationsApi.list('active'));
    } catch {
      this.locationsFailed.set(true);
    }
  }

  private async load(tab: FolieShopStockCountStatus): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    this.state.set('loading');
    try {
      const counts = await this.api.list(tab);
      if (reading === this.reading) {
        this.counts.set(counts);
        this.state.set('ready');
      }
    } catch {
      if (reading === this.reading) {
        this.state.set('error');
      }
    }
  }
}
