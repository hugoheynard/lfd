import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  DEFAULT_REVENUE_PERIOD,
  type ProductSalesRow,
  type ProductSalesView,
  type RevenuePeriodKey,
} from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import {
  FoldButtonComponent,
  FoldButtonIconComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInfoComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  FoldViewToggleComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { narrowViewport } from '../../../shared/viewport/narrow-viewport';
import {
  dayLabel,
  deltaOf,
  monthLabel,
  REVENUE_PERIOD_OPTIONS,
  revenuePeriodOf,
  shiftMonth,
  type Delta,
} from '../../chiffre-d-affaires/revenue-format';
import { DormantProductsCard } from '../dormant-products-card/dormant-products-card';
import { ProductPanel } from '../product-panel/product-panel';
import { gapLabel, quantityLabel } from '../product-sales-format';
import { ProductSalesService } from '../product-sales.service';

type LoadState = 'loading' | 'error' | 'ready';

/** « 2026-12-01 » → « 2026-12 ». */
const MONTH_KEY_LENGTH = 7;

interface FamilyRow {
  readonly key: string;
  readonly name: string;
  readonly products: string;
  readonly revenue: string;
  readonly delta: Delta;
}

interface ProductRow {
  readonly sku: string;
  readonly name: string;
  readonly family: string;
  readonly orders: string;
  readonly quantity: string;
  readonly revenue: string;
  readonly delta: Delta;
}

/** La clé d'une famille ; « Hors catalogue » n'a pas d'identifiant. */
const OUT_OF_CATALOGUE = 'hors-catalogue';

/**
 * **Analytics › Produits** — ce qui se vend, comment un produit évolue, et ce
 * qui dort au catalogue (`documentation/commandes/plan-analytics-produit.md`).
 *
 * Les commandes comptées sont celles du chiffre d'affaires, sur les mêmes
 * périodes. Le chiffre d'un produit est le HT de ses lignes **avant** les
 * remises portées par la commande et hors livraison : la somme des produits
 * n'est pas le CA marchandises, et la page montre l'écart plutôt que de le taire.
 */
@Component({
  selector: 'app-product-sales-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DormantProductsCard,
    FoldButtonComponent,
    FoldButtonIconComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInfoComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldViewToggleComponent,
  ],
  templateUrl: './product-sales-page.html',
  styleUrl: './product-sales-page.scss',
})
export class ProductSalesPage {
  private readonly api = inject(ProductSalesService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly narrow = narrowViewport();

  protected readonly periodOptions = REVENUE_PERIOD_OPTIONS;
  protected readonly period = signal<RevenuePeriodKey>(DEFAULT_REVENUE_PERIOD);
  /** Un mois passé choisi, `AAAA-MM` ; `null` = le mois en cours. */
  protected readonly month = signal<string | null>(null);
  /** Le mois en cours, tel que le serveur l'a lu : l'horloge qui fait foi est la sienne. */
  private readonly runningMonth = signal<string | null>(null);
  protected readonly shownMonth = computed(() => this.month() ?? this.runningMonth());
  protected readonly monthTitle = computed(() => {
    const month = this.shownMonth();
    return month === null ? '' : monthLabel(month);
  });
  protected readonly state = signal<LoadState>('loading');
  protected readonly view = signal<ProductSalesView | null>(null);

  /** « du 01/12/2026 au 18/12/2026 ». */
  private readonly periodSpan = computed(() => {
    const view = this.view();
    return view === null ? '' : `du ${dayLabel(view.current.from)} au ${dayLabel(view.current.to)}`;
  });
  protected readonly span = computed(() => {
    const view = this.view();
    return view === null
      ? ''
      : `Commandes passées ${this.periodSpan()}, comparées du ${dayLabel(view.previous.from)} au ${dayLabel(view.previous.to)}`;
  });

  protected readonly linesTotal = computed(() =>
    formatCents(this.view()?.current.linesHtCents ?? 0),
  );
  protected readonly goodsTotal = computed(() =>
    formatCents(this.view()?.current.goodsHtCents ?? 0),
  );
  protected readonly gap = computed(() => {
    const current = this.view()?.current;
    return current === undefined ? '' : gapLabel(current.linesHtCents, current.goodsHtCents);
  });

  protected readonly families = computed<readonly FamilyRow[]>(() =>
    (this.view()?.families ?? []).map((family) => ({
      key: family.familyId ?? OUT_OF_CATALOGUE,
      name: family.name,
      products: String(family.products),
      revenue: formatCents(family.revenueHtCents),
      delta: deltaOf(family.revenueHtCents, family.previousRevenueHtCents),
    })),
  );
  protected readonly products = computed<readonly ProductRow[]>(() =>
    (this.view()?.products ?? []).map(productRowOf),
  );

  protected readonly familyColumns: readonly FoldTableColumn<FamilyRow>[] = [
    { key: 'name', label: 'Famille' },
    { key: 'products', label: 'Produits', numeric: true },
    { key: 'revenue', label: 'HT', numeric: true },
    { key: 'delta', label: 'Évolution', numeric: true },
  ];
  protected readonly productColumns: readonly FoldTableColumn<ProductRow>[] = [
    { key: 'name', label: 'Produit' },
    { key: 'family', label: 'Famille' },
    { key: 'orders', label: 'Commandes', numeric: true },
    { key: 'quantity', label: 'Quantité' },
    { key: 'revenue', label: 'HT', numeric: true },
    { key: 'delta', label: 'Évolution', numeric: true },
  ];
  protected readonly familyKey = (row: FamilyRow): string => row.key;
  protected readonly productKey = (row: ProductRow): string => row.sku;
  protected readonly familiesEmpty = { title: 'Aucune vente sur la période.' };
  protected readonly productsEmpty = {
    title: 'Aucun produit vendu sur la période.',
    subtitle: 'Ni sur la période précédente.',
  };

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    const period = this.period();
    const month = period === 'month' ? this.month() : null;
    // Le classement affiché reste pendant qu'une autre période se charge.
    if (this.view() === null) {
      this.state.set('loading');
    }
    try {
      const view = await this.api.read(period, month);
      // Une autre période a été choisie entre-temps : sa réponse à elle fera foi.
      if (this.stillWanted(period, month)) {
        if (period === 'month' && month === null) {
          this.runningMonth.set(view.current.from.slice(0, MONTH_KEY_LENGTH));
        }
        this.view.set(view);
        this.state.set('ready');
      }
    } catch {
      if (this.stillWanted(period, month)) {
        this.view.set(null);
        this.state.set('error');
      }
    }
  }

  /** Un mois avant ou après ; revenir au mois en cours rend la lecture « à ce jour ». */
  protected stepMonth(delta: number): void {
    const shown = this.shownMonth();
    const running = this.runningMonth();
    if (shown === null || running === null) {
      return;
    }
    const next = shiftMonth(shown, delta);
    if (next > running) {
      return;
    }
    this.month.set(next === running ? null : next);
    void this.load();
  }

  protected choosePeriod(value: string): void {
    const period = revenuePeriodOf(value);
    if (period === null || period === this.period()) {
      return;
    }
    this.period.set(period);
    void this.load();
  }

  /** Le panneau lit les clients sur la période que la page montre. */
  protected openProduct(row: ProductRow): void {
    const period = this.period();
    this.panels.open(ProductPanel, {
      data: {
        sku: row.sku,
        name: row.name,
        period,
        month: period === 'month' ? this.month() : null,
        span: this.periodSpan(),
      },
      ...(this.narrow() ? { side: 'bottom' as const } : {}),
    });
  }

  private stillWanted(period: RevenuePeriodKey, month: string | null): boolean {
    return period === this.period() && (period !== 'month' || month === this.month());
  }
}

function productRowOf(product: ProductSalesRow): ProductRow {
  return {
    sku: product.sku,
    name: product.name,
    family: product.familyName,
    orders: String(product.orders),
    quantity: quantityLabel(product.pieces, product.weightGrams),
    revenue: formatCents(product.revenueHtCents),
    delta: deltaOf(product.revenueHtCents, product.previous.revenueHtCents),
  };
}
