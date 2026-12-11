import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  DEFAULT_REVENUE_PERIOD,
  type RevenuePeriodKey,
  type RevenueReportView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInfoComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldViewToggleComponent,
} from 'fold-ng';

import { Chart } from '../../../shared/chart/chart';
import { revenueChartOption } from '../revenue-chart';
import { RevenueBarsCard } from '../revenue-bars-card/revenue-bars-card';
import { RevenueClientsCard } from '../revenue-clients-card/revenue-clients-card';
import { RevenueDeliveryCard } from '../revenue-delivery-card/revenue-delivery-card';
import { RevenueFigures } from '../revenue-figures/revenue-figures';
import {
  CLIENTELE_LABELS,
  dayLabel,
  FULFILLMENT_LABELS,
  PROGRESS_TITLES,
  REVENUE_PERIOD_OPTIONS,
  revenuePeriodOf,
  shareRowsOf,
} from '../revenue-format';
import { RevenueShareCard } from '../revenue-share-card/revenue-share-card';
import { RevenueService } from '../revenue.service';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Analytics › Chiffre d'affaires** — la première vue de l'espace : combien on
 * vend, si ça monte, et qui le porte
 * (`documentation/commandes/le-chiffre-d-affaires.md`).
 */
@Component({
  selector: 'app-revenue-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Chart,
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInfoComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldViewToggleComponent,
    RevenueBarsCard,
    RevenueClientsCard,
    RevenueDeliveryCard,
    RevenueFigures,
    RevenueShareCard,
  ],
  templateUrl: './revenue-page.html',
  styleUrl: './revenue-page.scss',
})
export class RevenuePage {
  private readonly api = inject(RevenueService);

  protected readonly periodOptions = REVENUE_PERIOD_OPTIONS;
  protected readonly period = signal<RevenuePeriodKey>(DEFAULT_REVENUE_PERIOD);
  protected readonly state = signal<LoadState>('loading');
  protected readonly report = signal<RevenueReportView | null>(null);

  protected readonly chart = computed(() => {
    const report = this.report();
    return report === null ? null : revenueChartOption(report);
  });

  protected readonly progressTitle = computed(
    () => PROGRESS_TITLES[this.report()?.period ?? DEFAULT_REVENUE_PERIOD],
  );

  protected readonly span = computed(() => {
    const report = this.report();
    return report === null
      ? ''
      : `CA HT cumulé du ${dayLabel(report.current.from)} au ${dayLabel(report.current.to)}, comparé du ` +
          `${dayLabel(report.previous.from)} au ${dayLabel(report.previous.to)}`;
  });

  private readonly totalHtCents = computed(() => this.report()?.current.revenueHtCents ?? 0);
  protected readonly clientele = computed(() =>
    shareRowsOf(this.report()?.byClientele ?? [], CLIENTELE_LABELS, this.totalHtCents()),
  );
  protected readonly fulfillment = computed(() =>
    shareRowsOf(this.report()?.byFulfillment ?? [], FULFILLMENT_LABELS, this.totalHtCents()),
  );

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    const period = this.period();
    // Les chiffres affichés restent pendant qu'une autre période se charge : les
    // retirer recréerait la carte des barres, et perdrait son pas de temps.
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
