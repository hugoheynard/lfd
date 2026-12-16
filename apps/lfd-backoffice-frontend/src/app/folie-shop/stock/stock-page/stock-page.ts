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
import { Router, RouterLink } from '@angular/router';
import type {
  FolieShopStockLocationView,
  FolieShopStockWithBinsView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInputComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { articleName } from '../data/article-name';
import { StockLevelsService } from '../data/stock-levels.service';
import { StockLocationsService } from '../data/stock-locations.service';
import {
  activeBins,
  heldLabel,
  shelfContent,
  shelfOwner,
  shelfSharers,
  type ShelfRow,
  whereLabel,
} from '../data/stock-places';
import {
  EmptyShelfButton,
  type ExpectedShelf,
} from '../doubts/empty-shelf-button/empty-shelf-button';
import { StockPlacePicker } from '../stock-place-picker/stock-place-picker';
import { StockTabs } from '../stock-tabs/stock-tabs';

type LoadState = 'loading' | 'error' | 'ready';

const LOCATION_COLUMNS: readonly FoldTableColumn<FolieShopStockWithBinsView>[] = [
  { key: 'sku', label: 'Référence', value: (row) => row.sku },
  { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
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

const SHELF_COLUMNS: readonly FoldTableColumn<ShelfRow>[] = [
  { key: 'sku', label: 'Référence', value: (row) => row.sku },
  { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
  { key: 'holder', label: 'À qui', value: (row) => row.locationName },
  { key: 'quantity', label: 'Pièces', numeric: true, value: (row) => row.quantity },
];

/**
 * **Le stock** de la Folie Shop (`documentation/folie-shop/plan-stock.md`,
 * § 5.3) : ce qu'un emplacement tient, article par article, ou ce qu'une
 * adresse porte. Un article s'ouvre de la liste, ou par sa référence.
 *
 * L'emplacement et l'adresse sont dans l'URL : un lien y ramène. Sans
 * emplacement dans l'URL, le premier de la liste s'ouvre.
 *
 * À l'ouverture : **2 appels** (les emplacements, le contenu du premier). Une
 * adresse d'entrepôt en demande un de plus : l'en-ligne qu'il héberge range
 * sur les mêmes étagères, et l'étagère se montre entière. Trouvée vide, elle se
 * signale de sa ligne (`plan-stock.md`, § 10.4).
 */
@Component({
  selector: 'app-stock-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    EmptyShelfButton,
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInputComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
    StockPlacePicker,
    StockTabs,
  ],
  templateUrl: './stock-page.html',
  styleUrl: './stock-page.scss',
})
export class StockPage {
  private readonly locationsApi = inject(StockLocationsService);
  private readonly levels = inject(StockLevelsService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);

  /** Les paramètres `?emplacement=` et `?adresse=` de l'URL. */
  readonly emplacement = input<string>();
  readonly adresse = input<string>();

  protected readonly locationColumns = LOCATION_COLUMNS;
  protected readonly locationRowKey = (row: FolieShopStockWithBinsView): string => row.sku;
  protected readonly shelfRowKey = (row: ShelfRow): string => `${row.locationId}/${row.sku}`;

  protected readonly locationsState = signal<LoadState>('loading');
  protected readonly locations = signal<readonly FolieShopStockLocationView[]>([]);
  protected readonly stockState = signal<LoadState>('loading');
  private readonly stock = signal<readonly FolieShopStockWithBinsView[]>([]);
  readonly searchedSku = signal('');

  protected readonly location = computed(() => {
    const all = this.locations();
    return all.find(({ id }) => id === this.emplacement()) ?? all[0] ?? null;
  });
  protected readonly bin = computed(() => {
    const location = this.location();
    return location === null
      ? null
      : (activeBins(location, this.locations()).find(({ id }) => id === this.adresse()) ?? null);
  });
  protected readonly locationId = computed(() => this.location()?.id ?? null);
  protected readonly binId = computed(() => this.bin()?.id ?? null);

  /** L'entrepôt qui porte l'étagère : un doute ne se signale que là. */
  private readonly doubtWarehouse = computed(() => {
    const location = this.location();
    const owner = location === null ? null : shelfOwner(location, this.locations());
    return owner?.kind === 'warehouse' && this.permissions.can('folie_shop_stock:write')
      ? owner
      : null;
  });
  protected readonly shelfColumns = computed<readonly FoldTableColumn<ShelfRow>[]>(() =>
    this.doubtWarehouse() === null
      ? SHELF_COLUMNS
      : [...SHELF_COLUMNS, { key: 'actions', label: 'Actions' }],
  );

  protected readonly locationRows = computed(() =>
    this.stock().filter((row) => row.locationId === this.locationId()),
  );
  protected readonly shelfRows = computed(() => {
    const binId = this.binId();
    return binId === null ? [] : shelfContent(this.stock(), binId);
  });

  /** Les emplacements dont lire le contenu, en une clé : une autre adresse de la même étagère ne relit rien. */
  private readonly holderKey = computed(() => {
    const location = this.location();
    if (location === null) {
      return '';
    }
    const holders = this.bin() === null ? [location] : shelfSharers(location, this.locations());
    return holders.map(({ id }) => id).join('\n');
  });
  /** Le numéro de la dernière lecture : une réponse en retard ne remplace pas la bonne. */
  private reading = 0;

  constructor() {
    void this.loadLocations();
    effect(() => {
      const key = this.holderKey();
      if (key !== '') {
        untracked(() => void this.loadStock(key));
      }
    });
  }

  async loadLocations(): Promise<void> {
    this.locationsState.set('loading');
    try {
      this.locations.set(await this.locationsApi.list('active'));
      this.locationsState.set('ready');
    } catch {
      this.locationsState.set('error');
    }
  }

  protected reloadStock(): void {
    void this.loadStock(this.holderKey());
  }

  async chooseLocation(id: string | null): Promise<void> {
    await this.show({ emplacement: id, adresse: null });
  }

  async chooseBin(id: string | null): Promise<void> {
    await this.show({ emplacement: this.locationId(), adresse: id });
  }

  protected expectedShelf({ sku }: ShelfRow): ExpectedShelf | null {
    const [warehouse, bin] = [this.doubtWarehouse(), this.bin()];
    return warehouse === null || bin === null
      ? null
      : { warehouseId: warehouse.id, binId: bin.id, binCode: bin.code, sku };
  }

  protected openItem(sku: string): void {
    void this.router.navigate(['/folie-shop/stock/articles', sku]);
  }

  /** Les références du catalogue sont en majuscules : une saisie en minuscules les retrouve. */
  search(): void {
    const sku = this.searchedSku().trim().toUpperCase();
    if (sku !== '') {
      this.openItem(sku);
    }
  }

  private async show(queryParams: {
    readonly emplacement: string | null;
    readonly adresse: string | null;
  }): Promise<void> {
    await this.router.navigate(['/folie-shop/stock/articles'], { queryParams });
  }

  private async loadStock(key: string): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    this.stockState.set('loading');
    try {
      const stock = await Promise.all(key.split('\n').map((id) => this.levels.at(id)));
      if (reading === this.reading) {
        this.stock.set(stock.flat());
        this.stockState.set('ready');
      }
    } catch {
      if (reading === this.reading) {
        this.stockState.set('error');
      }
    }
  }
}
