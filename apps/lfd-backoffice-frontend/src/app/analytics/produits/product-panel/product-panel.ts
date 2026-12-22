import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  type OnInit,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  DEFAULT_REVENUE_GRAIN,
  type ProductClientsView,
  type ProductTrendView,
  type RevenueGrain,
  type RevenuePeriodKey,
} from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import {
  FoldButtonComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPanelHeaderComponent,
  FoldViewToggleComponent,
  type FoldPanelContent,
  type FoldPanelDefaults,
  type FoldTableColumn,
} from 'fold-ng';

import { Chart } from '../../../shared/chart/chart';
import { narrowViewport } from '../../../shared/viewport/narrow-viewport';
import { REVENUE_GRAIN_OPTIONS, revenueGrainOf } from '../../chiffre-d-affaires/revenue-format';
import { productBarsOption } from '../product-bars-chart';
import { quantityLabel } from '../product-sales-format';
import { ProductSalesService } from '../product-sales.service';

/** Ce que la page passe au panneau : le produit, et la période qu'elle montre. */
export interface ProductPanelData {
  readonly sku: string;
  readonly name: string;
  readonly period: RevenuePeriodKey;
  /** `AAAA-MM` d'un mois passé ; `null` = la période courante. */
  readonly month: string | null;
  /** « du 01/12/2026 au 18/12/2026 » : la période, dite comme sur la page. */
  readonly span: string;
}

type LoadState = 'loading' | 'error' | 'ready';

interface ClientRow {
  readonly key: string;
  readonly name: string;
  readonly companyId: string | null;
  readonly orders: string;
  readonly quantity: string;
  readonly revenue: string;
}

/**
 * **Un produit, ouvert depuis le classement** : ses barres par jour, semaine ou
 * mois, et les clients qui le commandent sur la période de la page, du plus gros
 * au plus petit. On le consulte à côté du classement, qui reste derrière.
 *
 * Deux lectures indépendantes : l'une en panne n'efface pas l'autre.
 */
@Component({
  selector: 'app-product-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Chart,
    FoldButtonComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPanelHeaderComponent,
    FoldViewToggleComponent,
    RouterLink,
  ],
  templateUrl: './product-panel.html',
  styleUrl: './product-panel.scss',
})
export class ProductPanel implements FoldPanelContent<ProductPanelData>, OnInit {
  static readonly foldPanel: FoldPanelDefaults = { side: 'right', width: 'lg', surface: 'solid' };

  private readonly api = inject(ProductSalesService);
  private readonly narrow = narrowViewport();

  readonly data = input<ProductPanelData | undefined>(undefined);

  protected readonly title = computed(() => this.data()?.name ?? '');
  protected readonly subtitle = computed(() => this.data()?.sku ?? '');
  protected readonly clientsSubtitle = computed(() => {
    const span = this.data()?.span ?? '';
    return span === '' ? '' : `Du plus gros au plus petit, ${span}.`;
  });

  protected readonly grainOptions = REVENUE_GRAIN_OPTIONS;
  protected readonly grain = signal<RevenueGrain>(DEFAULT_REVENUE_GRAIN);
  protected readonly barsState = signal<LoadState>('loading');
  private readonly trend = signal<ProductTrendView | null>(null);
  protected readonly chart = computed(() => {
    const trend = this.trend();
    // 31 barres sur un téléphone : pas la place d'un montant, l'infobulle le dit.
    return trend === null
      ? null
      : productBarsOption(trend, !(this.narrow() && trend.grain === 'day'));
  });

  protected readonly clientsState = signal<LoadState>('loading');
  private readonly clientsView = signal<ProductClientsView | null>(null);
  protected readonly clients = computed<readonly ClientRow[]>(() =>
    (this.clientsView()?.clients ?? []).map((client) => ({
      key: client.clientKey,
      name: client.name === '' ? 'Sans nom' : client.name,
      companyId: client.companyId,
      orders: String(client.orders),
      quantity: quantityLabel(client.pieces, client.weightGrams),
      revenue: formatCents(client.revenueHtCents),
    })),
  );
  protected readonly columns: readonly FoldTableColumn<ClientRow>[] = [
    { key: 'name', label: 'Client' },
    { key: 'quantity', label: 'Quantité' },
    { key: 'orders', label: 'Commandes', numeric: true },
    { key: 'revenue', label: 'HT', numeric: true },
  ];
  protected readonly rowKey = (row: ClientRow): string => row.key;
  protected readonly empty = { title: 'Aucun client sur la période.' };

  ngOnInit(): void {
    void this.loadBars();
    void this.loadClients();
  }

  protected async loadBars(): Promise<void> {
    const sku = this.data()?.sku;
    if (sku === undefined) {
      return;
    }
    const grain = this.grain();
    // Le graphe affiché reste pendant qu'un autre pas se charge : le panneau ne saute pas.
    if (this.trend() === null) {
      this.barsState.set('loading');
    }
    try {
      const trend = await this.api.bars(sku, grain);
      if (grain === this.grain()) {
        this.trend.set(trend);
        this.barsState.set('ready');
      }
    } catch {
      if (grain === this.grain()) {
        this.trend.set(null);
        this.barsState.set('error');
      }
    }
  }

  protected async loadClients(): Promise<void> {
    const data = this.data();
    if (data === undefined) {
      return;
    }
    this.clientsState.set('loading');
    try {
      this.clientsView.set(await this.api.clients(data.sku, data.period, data.month));
      this.clientsState.set('ready');
    } catch {
      this.clientsView.set(null);
      this.clientsState.set('error');
    }
  }

  protected chooseGrain(value: string): void {
    const grain = revenueGrainOf(value);
    if (grain === null || grain === this.grain()) {
      return;
    }
    this.grain.set(grain);
    void this.loadBars();
  }
}
