import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import type {
  FolieShopIncomingStockView,
  FolieShopItemStockView,
  FolieShopStockLocationView,
  FolieShopStockWithBinsView,
} from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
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
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { parisToday } from '../../../shared/paris-today';
import { dayLabel } from '../../data/day-label';
import { articleName } from '../data/article-name';
import { isLate, sourceLabel } from '../data/incoming-stock';
import { StockLevelsService } from '../data/stock-levels.service';
import { StockLocationsService } from '../data/stock-locations.service';
import { heldLabel, LOCATION_KIND_LABELS, whereLabel } from '../data/stock-places';
import { ItemValueCard } from '../value/item-value-card/item-value-card';

type LoadState = 'loading' | 'error' | 'ready';

const LOCATION_COLUMNS: readonly FoldTableColumn<FolieShopStockWithBinsView>[] = [
  { key: 'name', label: 'Emplacement', value: (row) => row.locationName },
  { key: 'kind', label: 'Sorte', value: (row) => LOCATION_KIND_LABELS[row.locationKind] },
  { key: 'onHand', label: 'Physique', numeric: true, value: (row) => heldLabel(row, row.onHand) },
  {
    key: 'reserved',
    label: 'Réservé',
    numeric: true,
    value: (row) => heldLabel(row, row.reserved),
  },
  { key: 'available', label: 'Disponible', numeric: true, value: (row) => row.available },
  { key: 'bins', label: 'Adresses', value: whereLabel },
];

/**
 * **Un article du stock** (`documentation/folie-shop/plan-stock.md`, § 5.3,
 * § 5.5) : ses pièces à chaque emplacement, et ce qui arrive, avec sa date.
 *
 * À l'ouverture : **2 appels**, l'article et les emplacements, dont l'à venir
 * ne porte que l'identifiant. Les noms manquants ne cachent pas les pièces :
 * l'échec se dit à côté. Sa valeur a sa carte, montée (1 appel de plus) sous
 * `folie_shop_stock_value` seulement.
 */
@Component({
  selector: 'app-item-stock-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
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
    ItemValueCard,
  ],
  templateUrl: './item-stock-page.html',
  styleUrl: './item-stock-page.scss',
})
export class ItemStockPage {
  private readonly levels = inject(StockLevelsService);
  private readonly locationsApi = inject(StockLocationsService);
  private readonly permissions = inject(PermissionsStore);

  /** Le segment `:sku` de la route. */
  readonly sku = input.required<string>();

  protected readonly locationColumns = LOCATION_COLUMNS;
  protected readonly locationRowKey = (row: FolieShopStockWithBinsView): string => row.locationId;
  protected readonly incomingRowKey = (row: FolieShopIncomingStockView): string =>
    `${row.source.kind}/${row.source.id}/${row.locationId}/${row.expectedOn}`;

  protected readonly state = signal<LoadState>('loading');
  protected readonly item = signal<FolieShopItemStockView | null>(null);
  /** `null` : les emplacements n'ont pas pu être lus. */
  private readonly locations = signal<readonly FolieShopStockLocationView[] | null>([]);
  private readonly today = signal(parisToday());

  /** Un kit virtuel n'a ni pièce ni valeur : tout vient de ses composants. */
  protected readonly virtualKit = computed(
    () => this.item()?.locations.some(({ computed: calculated }) => calculated) ?? false,
  );
  protected readonly canSeeValue = computed(
    () => this.permissions.can('folie_shop_stock_value:read') && !this.virtualKit(),
  );
  protected readonly name = computed(() => articleName(this.item()?.article));

  protected readonly namesMissing = computed(
    () => this.locations() === null && (this.item()?.incoming.length ?? 0) > 0,
  );
  protected readonly incomingColumns = computed<
    readonly FoldTableColumn<FolieShopIncomingStockView>[]
  >(() => {
    const names = new Map(this.locations()?.map(({ id, name }) => [id, name]));
    return [
      { key: 'expectedOn', label: 'Attendu le' },
      {
        key: 'location',
        label: 'Vers',
        value: (row) => names.get(row.locationId) ?? 'Nom indisponible',
      },
      { key: 'pieces', label: 'Pièces', numeric: true, value: (row) => row.pieces },
      { key: 'source', label: 'D’où', value: (row) => sourceLabel(row.source) },
    ];
  });

  constructor() {
    effect(() => {
      const sku = this.sku();
      untracked(() => void this.load(sku));
    });
  }

  async reload(): Promise<void> {
    await this.load(this.sku());
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected dayOf(row: FolieShopIncomingStockView): string {
    return dayLabel(row.expectedOn);
  }

  protected late(row: FolieShopIncomingStockView): boolean {
    return isLate(row.expectedOn, this.today());
  }

  private async load(sku: string): Promise<void> {
    this.state.set('loading');
    const locations = this.locationsApi.list('active').catch(() => null);
    try {
      const item = await this.levels.item(sku);
      this.locations.set(await locations);
      this.today.set(parisToday());
      this.item.set(item);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}
