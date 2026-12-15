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
  FolieShopStockLocationView,
  FolieShopTransferStatus,
  FolieShopTransferSummaryView,
} from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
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
import { expectedDayLabel } from '../../data/incoming-stock';
import { StockLocationsService } from '../../data/stock-locations.service';
import { readingsLabel } from '../../scan/data/scan-reading';
import { ScanSessions } from '../../scan/data/scan-sessions.service';
import { StockTabs } from '../../stock-tabs/stock-tabs';
import { transferWaiting } from '../data/transfer-desk';
import { routeLabel } from '../data/transfer-words';
import { TransfersService } from '../data/transfers.service';
import {
  DraftTransferPanel,
  type DraftTransferPanelData,
} from '../draft-transfer-panel/draft-transfer-panel';

type Row = FolieShopTransferSummaryView;
type TransfersTab = 'open' | 'received' | 'cancelled';

interface Group {
  readonly status: FolieShopTransferStatus;
  readonly title: string;
  readonly rows: readonly Row[];
}

const TABS: readonly FoldTabItem<TransfersTab>[] = [
  { key: 'open', label: 'En cours' },
  { key: 'received', label: 'Réceptionnés' },
  { key: 'cancelled', label: 'Annulés' },
];

/** Ce qui presse d'abord : ce qui arrive, puis ce qui doit partir. */
const GROUPS: Readonly<
  Record<TransfersTab, readonly { status: FolieShopTransferStatus; title: string }[]>
> = {
  open: [
    { status: 'shipped', title: 'En route' },
    { status: 'prepared', title: 'Préparés, à expédier' },
    { status: 'draft', title: 'Brouillons' },
  ],
  received: [{ status: 'received', title: 'Réceptionnés' }],
  cancelled: [{ status: 'cancelled', title: 'Annulés' }],
};

const COLUMNS: readonly FoldTableColumn<Row>[] = [
  { key: 'reference', label: 'Transfert' },
  { key: 'route', label: 'Trajet', value: routeLabel },
  { key: 'pieces', label: 'Pièces', numeric: true, value: (row) => row.pieces },
  {
    key: 'expected',
    label: 'Arrivée prévue',
    value: ({ expectedArrivalOn: day }) => (day === null ? '—' : expectedDayLabel(day)),
  },
];

/**
 * **Les transferts** (`documentation/folie-shop/plan-stock.md`, § 5.7), par
 * état ; un retard se voit sans ouvrir. Ceux dont des lectures attendent sur ce
 * poste le disent.
 *
 * À l'ouverture : **2 appels** (les transferts en cours, les emplacements), 1
 * de plus par onglet. L'API rend les réceptionnés et les annulés sans limite
 * (vérifié le 2026-12-15).
 */
@Component({
  selector: 'app-transfers-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    StockTabs,
  ],
  templateUrl: './transfers-page.html',
  styleUrl: './transfers-page.scss',
})
export class TransfersPage {
  private readonly api = inject(TransfersService);
  private readonly locationsApi = inject(StockLocationsService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);
  private readonly sessions = inject(ScanSessions);

  protected readonly tabs = TABS;
  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: Row): string => row.id;

  readonly tab = signal<TransfersTab>('open');
  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  private readonly transfers = signal<readonly Row[]>([]);
  /** `null` : pas encore lus, ou illisibles ; sans eux, rien ne se crée. */
  protected readonly locations = signal<readonly FolieShopStockLocationView[] | null>(null);
  protected readonly locationsFailed = signal(false);
  private readonly waiting = signal<ReadonlyMap<string, number>>(new Map());
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_stock:write'));
  protected readonly groups = computed<readonly Group[]>(() =>
    GROUPS[this.tab()]
      .map((group) => ({
        ...group,
        rows: this.transfers().filter(({ status }) => status === group.status),
      }))
      .filter(({ rows }) => rows.length > 0),
  );
  /** Le numéro de la dernière lecture : une réponse en retard ne remplace pas la bonne. */
  private reading = 0;

  constructor() {
    void this.loadLocations();
    void this.sessions.waitingCounts().then(
      (counts) => this.waiting.set(counts),
      // La file illisible se dira à l'ouverture du transfert : la liste reste utile.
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
  protected transferOf(row: Row): Row {
    return row;
  }

  protected waitingOf({ id }: Row): string | null {
    const count = transferWaiting(this.waiting(), id);
    return count === 0 ? null : `${readingsLabel(count)} à envoyer de ce poste`;
  }

  async draft(): Promise<void> {
    const locations = this.locations();
    if (locations === null) {
      return;
    }
    const id = await this.panels.open<DraftTransferPanelData, string>(DraftTransferPanel, {
      data: { locations },
    }).closed;
    if (id !== undefined) {
      this.open(id);
    }
  }

  open(id: string): void {
    void this.router.navigate(['/folie-shop/stock/transferts', id]);
  }

  async loadLocations(): Promise<void> {
    this.locationsFailed.set(false);
    try {
      this.locations.set(await this.locationsApi.list('active'));
    } catch {
      this.locationsFailed.set(true);
    }
  }

  private async load(tab: TransfersTab): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    this.state.set('loading');
    try {
      const transfers = await this.api.list(tab);
      if (reading === this.reading) {
        this.transfers.set(transfers);
        this.state.set('ready');
      }
    } catch {
      if (reading === this.reading) {
        this.state.set('error');
      }
    }
  }
}
