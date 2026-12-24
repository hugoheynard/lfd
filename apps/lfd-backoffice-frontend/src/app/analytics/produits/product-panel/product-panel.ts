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
  type BasketClientele,
  type ProductClientsView,
  type ProductSalesRow,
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
import {
  deltaOf,
  REVENUE_GRAIN_OPTIONS,
  revenueGrainOf,
} from '../../chiffre-d-affaires/revenue-format';
import { productBarsOption } from '../product-bars-chart';
import { ProductCompanions } from '../product-companions/product-companions';
import { quantityLabel } from '../product-sales-format';
import { ProductSalesService } from '../product-sales.service';

/** Ce que la page passe au panneau : le produit, et la période qu'elle montre. */
export interface ProductPanelData {
  readonly sku: string;
  readonly period: RevenuePeriodKey;
  /** `AAAA-MM` d'un mois passé ; `null` = la période courante. */
  readonly month: string | null;
  /** `null` : toutes les commandes. */
  readonly clientele: BasketClientele | null;
  /** « du 01/12/2026 au 18/12/2026 » : la période, dite comme sur la page. */
  readonly span: string;
  /** Sa ligne au classement ; `null` : rien vendu sur les deux périodes ; absente : pas lue. */
  readonly sales?: ProductSalesRow | null | undefined;
}

/** Un chiffre de tête du panneau. */
interface Figure {
  readonly label: string;
  readonly value: string;
  readonly foot: string;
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
    ProductCompanions,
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

  protected readonly title = computed(
    () => this.data()?.sales?.name ?? this.trend()?.name ?? this.data()?.sku ?? '',
  );
  protected readonly subtitle = computed(() => this.data()?.sku ?? '');
  protected readonly clientsSubtitle = computed(() => {
    const span = this.data()?.span ?? '';
    return span === '' ? '' : `Du plus gros au plus petit, ${span}.`;
  });

  protected readonly figures = computed<readonly Figure[]>(() => {
    const sales = this.data()?.sales;
    if (sales === undefined || sales === null) {
      return [];
    }
    const { clients, returningClients } = sales;
    return [
      {
        label: 'Ventes HT',
        value: formatCents(sales.revenueHtCents),
        foot: deltaOf(sales.revenueHtCents, sales.previous.revenueHtCents).label,
      },
      {
        label: 'Quantité',
        value: quantityLabel(sales.pieces, sales.weightGrams),
        foot: `avant : ${quantityLabel(sales.previous.pieces, sales.previous.weightGrams)}`,
      },
      {
        label: 'Commandes',
        value: String(sales.orders),
        foot: `avant : ${String(sales.previous.orders)}`,
      },
      {
        label: 'Clients',
        value: String(clients),
        foot:
          returningClients === 0
            ? 'aucun n’en a repris'
            : `dont ${String(returningClients)} en ${returningClients > 1 ? 'ont' : 'a'} repris`,
      },
    ];
  });
  /** La page a lu ses ventes, et ce produit n'y est pas. */
  protected readonly unsold = computed(() => this.data()?.sales === null);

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
      const trend = await this.api.bars(sku, grain, this.data()?.clientele ?? null);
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
      this.clientsView.set(
        await this.api.clients(data.sku, data.period, data.month, data.clientele),
      );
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
