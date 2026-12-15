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
  FolieShopAwaitedShipmentView,
  FolieShopReceiptSummaryView,
  FolieShopStockLocationView,
} from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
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
import { factWhen } from '../../../../shared/journal/units';
import { expectedDayLabel } from '../../data/incoming-stock';
import { StockLocationsService } from '../../data/stock-locations.service';
import { readingsLabel } from '../../scan/data/scan-reading';
import { ScanSessions } from '../../scan/data/scan-sessions.service';
import { StockTabs } from '../../stock-tabs/stock-tabs';
import { receiptSessionId } from '../data/receipt-desk';
import { ReceiptsService } from '../data/receipts.service';
import {
  OpenReceiptPanel,
  type OpenReceiptPanelData,
} from '../open-receipt-panel/open-receipt-panel';

type ReceiptsTab = 'open' | 'validated';

const TABS: readonly FoldTabItem<ReceiptsTab>[] = [
  { key: 'open', label: 'À recevoir et en cours' },
  { key: 'validated', label: 'Validées' },
];

/**
 * **Les réceptions** (`documentation/folie-shop/plan-stock.md`, § 5.6) : les
 * conteneurs arrivés, les comptages en cours, et ce qui est validé. Une
 * réception dont des lectures attendent sur ce poste le dit : il faut
 * l'ouvrir pour les envoyer.
 *
 * À l'ouverture : **3 appels** (les conteneurs, les réceptions en cours, les
 * emplacements). Un de plus pour l'onglet des validées.
 */
@Component({
  selector: 'app-receipts-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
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
  templateUrl: './receipts-page.html',
  styleUrl: './receipts-page.scss',
})
export class ReceiptsPage {
  private readonly api = inject(ReceiptsService);
  private readonly locationsApi = inject(StockLocationsService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);
  private readonly sessions = inject(ScanSessions);

  protected readonly tabs = TABS;
  protected readonly awaitedKey = (row: FolieShopAwaitedShipmentView): string => row.id;
  protected readonly receiptKey = (row: FolieShopReceiptSummaryView): string => row.id;

  readonly tab = signal<ReceiptsTab>('open');
  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly awaited = signal<readonly FolieShopAwaitedShipmentView[]>([]);
  protected readonly receipts = signal<readonly FolieShopReceiptSummaryView[]>([]);
  private readonly locations = signal<readonly FolieShopStockLocationView[]>([]);
  private readonly waiting = signal<ReadonlyMap<string, number>>(new Map());
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_stock:write'));

  protected readonly awaitedColumns = computed<
    readonly FoldTableColumn<FolieShopAwaitedShipmentView>[]
  >(() => [
    { key: 'reference', label: 'Conteneur', value: (row) => row.reference },
    { key: 'arrived', label: 'Arrivé le', value: (row) => expectedDayLabel(row.arrivedOn) },
    { key: 'warehouse', label: 'Entrepôt', value: (row) => this.warehouseName(row.warehouseId) },
    { key: 'pieces', label: 'Pièces annoncées', numeric: true, value: (row) => row.pieces },
    ...(this.canWrite() ? [{ key: 'actions', label: 'Actions' }] : []),
  ]);
  protected readonly receiptColumns = computed<
    readonly FoldTableColumn<FolieShopReceiptSummaryView>[]
  >(() => [
    { key: 'reference', label: 'Conteneur' },
    { key: 'warehouse', label: 'Entrepôt', value: (row) => this.warehouseName(row.warehouseId) },
    { key: 'opened', label: 'Ouverte le', value: (row) => factWhen(row.openedAt) },
    ...(this.tab() === 'validated'
      ? [
          {
            key: 'validated',
            label: 'Validée le',
            value: (row: FolieShopReceiptSummaryView) =>
              row.validatedAt === null ? '—' : factWhen(row.validatedAt),
          },
        ]
      : []),
  ]);
  /** Le numéro de la dernière lecture : une réponse en retard ne remplace pas la bonne. */
  private reading = 0;

  constructor() {
    void this.loadLocations();
    void this.sessions.waitingCounts().then(
      (counts) => this.waiting.set(counts),
      // La file illisible se dira à l'ouverture de la réception : la liste reste utile.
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
  protected shipmentOf(row: FolieShopAwaitedShipmentView): FolieShopAwaitedShipmentView {
    return row;
  }

  protected receiptOf(row: FolieShopReceiptSummaryView): FolieShopReceiptSummaryView {
    return row;
  }

  protected waitingOf(receipt: FolieShopReceiptSummaryView): string | null {
    const count = this.waiting().get(receiptSessionId(receipt.id)) ?? 0;
    return count === 0 ? null : `${readingsLabel(count)} à envoyer de ce poste`;
  }

  async receive(shipment: FolieShopAwaitedShipmentView): Promise<void> {
    const id = await this.panels.open<OpenReceiptPanelData, string>(OpenReceiptPanel, {
      data: { shipment, locations: this.locations() },
    }).closed;
    if (id === undefined) {
      // Un refus veut souvent dire qu'un autre poste l'a ouverte : la liste le montrera.
      await this.reload();
    } else {
      this.open(id);
    }
  }

  open(id: string): void {
    void this.router.navigate(['/folie-shop/stock/receptions', id]);
  }

  private warehouseName(id: string): string {
    return this.locations().find((location) => location.id === id)?.name ?? 'Nom indisponible';
  }

  private async loadLocations(): Promise<void> {
    try {
      this.locations.set(await this.locationsApi.list('active'));
    } catch {
      this.locations.set([]);
    }
  }

  private async load(tab: ReceiptsTab): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    this.state.set('loading');
    try {
      const [awaited, receipts] = await Promise.all([
        tab === 'open' ? this.api.awaited() : Promise.resolve([]),
        this.api.list(tab === 'open' ? 'counting' : 'validated'),
      ]);
      if (reading === this.reading) {
        this.awaited.set(awaited);
        this.receipts.set(receipts);
        this.state.set('ready');
      }
    } catch {
      if (reading === this.reading) {
        this.state.set('error');
      }
    }
  }
}
