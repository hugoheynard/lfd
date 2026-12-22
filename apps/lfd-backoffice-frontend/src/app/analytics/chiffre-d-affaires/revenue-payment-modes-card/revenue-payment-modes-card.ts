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
import {
  DEFAULT_REVENUE_PAYMENT_MODE_GRAIN,
  type RevenuePaymentModeGrain,
  type RevenuePaymentModesTrendView,
  type RevenuePaymentModesView,
  type RevenuePeriodKey,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInfoComponent,
  FoldLoadingStateComponent,
  FoldViewToggleComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { Chart } from '../../../shared/chart/chart';
import { narrowViewport } from '../../../shared/viewport/narrow-viewport';
import {
  PAYMENT_MODE_GRAIN_OPTIONS,
  PAYMENT_MODE_MEASURE_OPTIONS,
  paymentModeRowsOf,
  paymentModesOption,
  paymentModesTrendOption,
  type PaymentModeMeasure,
  type PaymentModeRow,
} from '../revenue-payment-modes';
import { RevenueService } from '../revenue.service';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Les modes de paiement des comptes pros** : leur répartition sur la période
 * de la page, puis son évolution à son propre pas — comme les barres du CA,
 * elle répond à une autre question que la période choisie.
 */
@Component({
  selector: 'app-revenue-payment-modes-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Chart,
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInfoComponent,
    FoldLoadingStateComponent,
    FoldViewToggleComponent,
  ],
  templateUrl: './revenue-payment-modes-card.html',
  styleUrl: './revenue-payment-modes-card.scss',
})
export class RevenuePaymentModesCard {
  private readonly api = inject(RevenueService);
  private readonly narrow = narrowViewport();

  readonly period = input.required<RevenuePeriodKey>();
  /** Un mois passé, `AAAA-MM` ; `null` = le mois en cours. */
  readonly month = input<string | null>(null);

  protected readonly state = signal<LoadState>('loading');
  private readonly view = signal<RevenuePaymentModesView | null>(null);
  protected readonly rows = computed(() => {
    const view = this.view();
    return view === null || view.current.accounts === 0 ? [] : paymentModeRowsOf(view);
  });
  protected readonly chart = computed(() => {
    const view = this.view();
    return view === null ? null : paymentModesOption(view);
  });

  protected readonly grainOptions = PAYMENT_MODE_GRAIN_OPTIONS;
  protected readonly grain = signal<RevenuePaymentModeGrain>(DEFAULT_REVENUE_PAYMENT_MODE_GRAIN);
  protected readonly measureOptions = PAYMENT_MODE_MEASURE_OPTIONS;
  protected readonly measure = signal<PaymentModeMeasure>('accounts');
  protected readonly trendState = signal<LoadState>('loading');
  private readonly trend = signal<RevenuePaymentModesTrendView | null>(null);
  protected readonly trendChart = computed(() => {
    const trend = this.trend();
    // Douze pourcentages ne tiennent pas sur un téléphone : l'infobulle les dit.
    return trend === null ? null : paymentModesTrendOption(trend, this.measure(), !this.narrow());
  });

  protected readonly columns: readonly FoldTableColumn<PaymentModeRow>[] = [
    { key: 'label', label: 'Mode' },
    { key: 'accounts', label: 'Comptes', numeric: true },
    { key: 'accountsPercent', label: '% des comptes', numeric: true },
    { key: 'revenue', label: 'CA HT', numeric: true },
    { key: 'revenuePercent', label: '% du CA pro', numeric: true },
    { key: 'delta', label: 'Évolution du CA', numeric: true },
  ];
  protected readonly rowKey = (row: PaymentModeRow): string => row.key;
  protected readonly empty = { title: 'Aucune vente à un pro sur la période.' };

  constructor() {
    effect(() => {
      this.period();
      this.month();
      untracked(() => void this.load());
    });
    void this.loadTrend();
  }

  protected async load(): Promise<void> {
    const period = this.period();
    const month = this.month();
    const wanted = (): boolean => period === this.period() && month === this.month();
    if (this.view() === null) {
      this.state.set('loading');
    }
    try {
      const view = await this.api.paymentModes(period, month);
      if (wanted()) {
        this.view.set(view);
        this.state.set('ready');
      }
    } catch {
      if (wanted()) {
        this.view.set(null);
        this.state.set('error');
      }
    }
  }

  protected async loadTrend(): Promise<void> {
    const grain = this.grain();
    if (this.trend() === null) {
      this.trendState.set('loading');
    }
    try {
      const trend = await this.api.paymentModesTrend(grain);
      if (grain === this.grain()) {
        this.trend.set(trend);
        this.trendState.set('ready');
      }
    } catch {
      if (grain === this.grain()) {
        this.trend.set(null);
        this.trendState.set('error');
      }
    }
  }

  protected chooseGrain(value: string): void {
    const grain = this.grainOptions.find((option) => option.value === value)?.value;
    if (grain === undefined || grain === this.grain()) {
      return;
    }
    this.grain.set(grain);
    void this.loadTrend();
  }

  protected chooseMeasure(value: string): void {
    const measure = this.measureOptions.find((option) => option.value === value)?.value;
    if (measure !== undefined) {
      this.measure.set(measure);
    }
  }
}
