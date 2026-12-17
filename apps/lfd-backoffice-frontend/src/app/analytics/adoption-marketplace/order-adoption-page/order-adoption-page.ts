import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  DEFAULT_REVENUE_PERIOD,
  type OrderAdoptionView,
  type RevenuePeriodKey,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInfoComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldViewToggleComponent,
} from 'fold-ng';

import {
  dayLabel,
  REVENUE_PERIOD_OPTIONS,
  revenuePeriodOf,
} from '../../chiffre-d-affaires/revenue-format';
import {
  ADOPTION_COLUMNS,
  adoptionHeadlinesOf,
  type AdoptionRow,
  adoptionRowsOf,
} from '../order-adoption-format';
import { OrderAdoptionTrend } from '../order-adoption-trend/order-adoption-trend';
import { OrderAdoptionService } from '../order-adoption.service';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Analytics › Adoption marketplace** — les clients commandent-ils seuls, ou
 * passent-ils encore par l'équipe
 * (`documentation/commandes/adoption-marketplace.md`).
 */
@Component({
  selector: 'app-order-adoption-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInfoComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldViewToggleComponent,
    OrderAdoptionTrend,
  ],
  templateUrl: './order-adoption-page.html',
  styleUrl: './order-adoption-page.scss',
})
export class OrderAdoptionPage {
  private readonly api = inject(OrderAdoptionService);

  protected readonly columns = ADOPTION_COLUMNS;
  protected readonly rowKey = (row: AdoptionRow): string => row.key;
  protected readonly periodOptions = REVENUE_PERIOD_OPTIONS;
  protected readonly period = signal<RevenuePeriodKey>(DEFAULT_REVENUE_PERIOD);
  protected readonly state = signal<LoadState>('loading');
  protected readonly report = signal<OrderAdoptionView | null>(null);

  protected readonly headlines = computed(() =>
    adoptionHeadlinesOf(this.report()?.byHorizon ?? []),
  );
  protected readonly rows = computed(() => adoptionRowsOf(this.report()?.byHorizon ?? []));
  protected readonly span = computed(() => {
    const report = this.report();
    return report === null
      ? ''
      : `Commandes passées du ${dayLabel(report.current.from)} au ${dayLabel(report.current.to)}, ` +
          `comparées du ${dayLabel(report.previous.from)} au ${dayLabel(report.previous.to)}`;
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    const period = this.period();
    if (this.report() === null) {
      this.state.set('loading');
    }
    try {
      const report = await this.api.read(period);
      // Une autre période a été choisie entre-temps : sa réponse à elle fera foi.
      if (period === this.period()) {
        this.report.set(report);
        this.state.set('ready');
      }
    } catch {
      if (period === this.period()) {
        this.report.set(null);
        this.state.set('error');
      }
    }
  }

  protected choosePeriod(value: string): void {
    const period = revenuePeriodOf(value);
    if (period === null || period === this.period()) {
      return;
    }
    this.period.set(period);
    void this.load();
  }
}
