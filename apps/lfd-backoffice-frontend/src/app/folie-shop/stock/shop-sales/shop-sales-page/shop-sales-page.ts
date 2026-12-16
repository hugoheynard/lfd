import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { FolieShopShopSalesView, FolieShopStockLocationView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { piecesLabel } from '../../../purchasing/data/order-words';
import { expectedDayLabel } from '../../data/incoming-stock';
import { StockLocationsService } from '../../data/stock-locations.service';
import { StockTabs } from '../../stock-tabs/stock-tabs';
import { ShopSalesService } from '../data/shop-sales.service';

type Row = FolieShopShopSalesView;

function total(row: Row, of: (line: Row['lines'][number]) => number): number {
  return row.lines.reduce((sum, line) => sum + of(line), 0);
}

/**
 * **Les ventes des boutiques** (`documentation/folie-shop/plan-stock.md`, § 8) :
 * leur caisse est hors du système, une saisie par jour fait descendre leur
 * stock.
 *
 * **2 appels** à l'ouverture (les ventes, les emplacements), 1 par boutique
 * choisie.
 */
@Component({
  selector: 'app-shop-sales-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
    StockTabs,
  ],
  templateUrl: './shop-sales-page.html',
  styleUrl: './shop-sales-page.scss',
})
export class ShopSalesPage {
  private readonly api = inject(ShopSalesService);
  private readonly locationsApi = inject(StockLocationsService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);

  protected readonly columns: readonly FoldTableColumn<Row>[] = [
    { key: 'day', label: 'Jour', value: (row) => expectedDayLabel(row.soldOn) },
    { key: 'shop', label: 'Boutique', value: (row) => row.shop.name },
    {
      key: 'pieces',
      label: 'Pièces vendues',
      numeric: true,
      value: (row) => total(row, ({ quantity }) => quantity),
    },
    { key: 'notes', label: 'À savoir' },
  ];
  protected readonly rowKey = (row: Row): string => row.id;

  /** `null` : toutes les boutiques. */
  readonly shopId = signal<string | null>(null);
  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly sales = signal<readonly Row[]>([]);
  private readonly locations = signal<readonly FolieShopStockLocationView[]>([]);
  protected readonly shopsFailed = signal(false);
  protected readonly shopOptions = computed(() =>
    this.locations()
      .filter(({ kind }) => kind === 'shop')
      .map(({ id, name }) => ({ value: id, label: name })),
  );
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_stock:write'));
  /** Le numéro de la dernière lecture : une réponse en retard ne remplace pas la bonne. */
  private reading = 0;

  constructor() {
    void this.loadShops();
    effect(() => {
      const shopId = this.shopId();
      untracked(() => void this.load(shopId));
    });
  }

  async reload(): Promise<void> {
    await this.load(this.shopId());
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected rowOf(row: Row): Row {
    return row;
  }

  protected missingLabel(row: Row): string | null {
    const missing = total(row, (line) => line.missing);
    return missing === 0 ? null : `${piecesLabel(missing)} en écart`;
  }

  open(id: string): void {
    void this.router.navigate(['/folie-shop/stock/ventes', id]);
  }

  /** Sans les boutiques, la liste se lit quand même : seul le tri manque. */
  async loadShops(): Promise<void> {
    this.shopsFailed.set(false);
    try {
      this.locations.set(await this.locationsApi.list('active'));
    } catch {
      this.shopsFailed.set(true);
    }
  }

  private async load(shopId: string | null): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    this.state.set('loading');
    try {
      const sales = await this.api.list(shopId);
      if (reading === this.reading) {
        this.sales.set(sales);
        this.state.set('ready');
      }
    } catch {
      if (reading === this.reading) {
        this.state.set('error');
      }
    }
  }
}
