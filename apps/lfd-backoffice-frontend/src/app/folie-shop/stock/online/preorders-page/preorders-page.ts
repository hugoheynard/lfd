import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  FolieShopPreorderQuotaView,
  FolieShopStockLocationView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldDataTableRowDetailDirective,
  FoldDataTableRowNoteDirective,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  type FoldTableColumn,
  type FoldTableTone,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { articleName } from '../../data/article-name';
import { StockLocationsService } from '../../data/stock-locations.service';
import { StockTabs } from '../../stock-tabs/stock-tabs';
import { PreorderQuotasService } from '../data/preorder-quotas.service';
import { arrivalLabel, overpromiseLabel, placesLeft, quotaKey } from '../data/preorder-words';
import { OnlineShopNotice } from '../online-shop-notice/online-shop-notice';
import {
  type OnlinePlace,
  PreorderCapPanel,
  type PreorderCapPanelData,
} from '../preorder-cap-panel/preorder-cap-panel';

type Quota = FolieShopPreorderQuotaView;
type Waiting = Quota['waiting'][number];

const COLUMNS: readonly FoldTableColumn<Quota>[] = [
  { key: 'sku', label: 'Référence', value: (row) => row.sku },
  { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
  { key: 'place', label: 'Vendu sur', value: (row) => row.locationName },
  { key: 'cap', label: 'Ouvertes à la vente', numeric: true, value: (row) => row.cap },
  { key: 'reserved', label: 'Déjà promises', numeric: true, value: (row) => row.reserved },
  { key: 'left', label: 'Encore à vendre', numeric: true, value: placesLeft },
  { key: 'arrival', label: 'Ce qui arrive', value: arrivalLabel },
];

const WAITING_COLUMNS: readonly FoldTableColumn<Waiting>[] = [
  { key: 'line', label: 'Ligne de commande', value: (row) => row.orderLineRef },
  { key: 'pieces', label: 'Pièces', numeric: true, value: (row) => row.pieces },
];

/**
 * **Les précommandes** (`documentation/folie-shop/plan-stock.md`, § 7.2) :
 * combien se vend d'avance, qui attend, ce qui arrive et quand. Un contingent
 * qui dépasse l'à venir se signale avec son geste de sortie.
 *
 * **2 appels** à l'ouverture (les contingents, les emplacements), autant après
 * un geste.
 */
@Component({
  selector: 'app-preorders-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldDataTableRowDetailDirective,
    FoldDataTableRowNoteDirective,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    OnlineShopNotice,
    RouterLink,
    StockTabs,
  ],
  templateUrl: './preorders-page.html',
  styleUrl: './preorders-page.scss',
})
export class PreordersPage {
  private readonly api = inject(PreorderQuotasService);
  private readonly locationsApi = inject(StockLocationsService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly quotas = signal<readonly Quota[]>([]);
  private readonly locations = signal<readonly FolieShopStockLocationView[]>([]);
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_stock:write'));
  /** Les emplacements en ligne, et l'entrepôt où arrivent leurs pièces. */
  protected readonly places = computed<readonly OnlinePlace[]>(() => {
    const all = this.locations();
    return all.flatMap(({ id, kind, name, hostedInId }) => {
      const warehouse = all.find((host) => host.id === hostedInId);
      return kind !== 'online' || warehouse === undefined
        ? []
        : [{ id, name, warehouse: { id: warehouse.id, name: warehouse.name } }];
    });
  });

  protected readonly columns = computed<readonly FoldTableColumn<Quota>[]>(() =>
    this.canWrite() ? [...COLUMNS, { key: 'actions', label: 'Actions' }] : COLUMNS,
  );
  protected readonly waitingColumns = WAITING_COLUMNS;
  protected readonly rowKey = quotaKey;
  protected readonly waitingKey = (row: Waiting): string => row.orderLineRef;
  protected readonly isOverpromised = (row: Quota): boolean => row.overpromised;
  protected readonly rowTone = (row: Quota): FoldTableTone => (row.overpromised ? 'alert' : null);
  protected readonly overpromiseOf = overpromiseLabel;

  constructor() {
    void this.load();
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected quotaOf(row: Quota): Quota {
    return row;
  }

  /** @param quota le contingent à changer ; `null` : en ouvrir un. */
  async edit(quota: Quota | null): Promise<void> {
    const done = await this.panels.open<PreorderCapPanelData, true>(PreorderCapPanel, {
      data: {
        quota,
        quotas: this.quotas(),
        places: this.places(),
        // L'en-ligne, les entrepôts et les boutiques : où chercher les articles à proposer.
        sourceIds: this.locations()
          .filter(({ kind }) => kind === 'warehouse' || kind === 'shop' || kind === 'online')
          .map(({ id }) => id),
      },
    }).closed;
    if (done === true) {
      await this.load();
    }
  }

  async load(): Promise<void> {
    this.state.set('loading');
    try {
      const [quotas, locations] = await Promise.all([
        this.api.list(),
        this.locationsApi.list('active'),
      ]);
      this.quotas.set(quotas);
      this.locations.set(locations);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}
