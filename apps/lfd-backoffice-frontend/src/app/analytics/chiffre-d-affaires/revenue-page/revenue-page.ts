import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import {
  DEFAULT_REVENUE_PERIOD,
  type RevenuePeriodKey,
  type RevenueReportView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldButtonIconComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInfoComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldViewToggleComponent,
} from 'fold-ng';

import { formatCents } from '@lfd/b2b-ui/order';

import { Chart } from '../../../shared/chart/chart';
import { BasketView } from '../panier/basket-view/basket-view';
import { revenueChartOption } from '../revenue-chart';
import { RevenueBarsCard } from '../revenue-bars-card/revenue-bars-card';
import { RevenueClientsCard } from '../revenue-clients-card/revenue-clients-card';
import { RevenueDeliveryCard } from '../revenue-delivery-card/revenue-delivery-card';
import { RevenueFigures } from '../revenue-figures/revenue-figures';
import {
  activityRowsOf,
  BASKET_VIEW,
  CLIENTELE_LABELS,
  dayLabel,
  FULFILLMENT_LABELS,
  monthLabel,
  PROGRESS_TITLES,
  REVENUE_PERIOD_OPTIONS,
  revenuePeriodOf,
  shareRowsOf,
  shiftMonth,
} from '../revenue-format';
import { RevenuePaymentModesCard } from '../revenue-payment-modes-card/revenue-payment-modes-card';
import { RevenueShareCard } from '../revenue-share-card/revenue-share-card';
import { RevenueService } from '../revenue.service';

type LoadState = 'loading' | 'error' | 'ready';

/** « 2026-12-01 » → « 2026-12 ». */
const MONTH_KEY_LENGTH = 7;

/**
 * **Analytics › Chiffre d'affaires** — la première vue de l'espace : combien on
 * vend, si ça monte, et qui le porte
 * (`documentation/commandes/le-chiffre-d-affaires.md`).
 */
@Component({
  selector: 'app-revenue-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BasketView,
    Chart,
    FoldButtonComponent,
    FoldButtonIconComponent,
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
    RevenuePaymentModesCard,
    RevenueShareCard,
  ],
  templateUrl: './revenue-page.html',
  styleUrl: './revenue-page.scss',
})
export class RevenuePage {
  private readonly api = inject(RevenueService);

  /** `?vue=panier` : le panier moyen déplié ; toute autre valeur, le chiffre d'affaires. */
  readonly vue = input<string>();
  protected readonly basketOpen = computed(() => this.vue() === BASKET_VIEW);
  protected readonly askedMonth = computed(() => (this.period() === 'month' ? this.month() : null));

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
  protected readonly total = computed(() => formatCents(this.totalHtCents()));
  protected readonly clientele = computed(() =>
    shareRowsOf(this.report()?.byClientele ?? [], CLIENTELE_LABELS, this.totalHtCents()),
  );
  protected readonly fulfillment = computed(() =>
    shareRowsOf(this.report()?.byFulfillment ?? [], FULFILLMENT_LABELS, this.totalHtCents()),
  );

  private readonly proHtCents = computed(() => this.report()?.activityRevenueHtCents ?? 0);
  protected readonly proTotal = computed(() => formatCents(this.proHtCents()));
  protected readonly activity = computed(() =>
    activityRowsOf(this.report()?.byActivity ?? [], this.proHtCents()),
  );

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    const period = this.period();
    const month = period === 'month' ? this.month() : null;
    // Les chiffres affichés restent pendant qu'une autre période se charge : les
    // retirer recréerait la carte des barres, et perdrait son pas de temps.
    if (this.report() === null) {
      this.state.set('loading');
    }
    try {
      const report = await this.api.read(period, month);
      // Une autre période a été choisie entre-temps : sa réponse à elle fera foi.
      if (this.stillWanted(period, month)) {
        if (period === 'month' && month === null) {
          this.runningMonth.set(report.current.from.slice(0, MONTH_KEY_LENGTH));
        }
        this.report.set(report);
        this.state.set('ready');
      }
    } catch {
      if (this.stillWanted(period, month)) {
        this.report.set(null);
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

  private stillWanted(period: RevenuePeriodKey, month: string | null): boolean {
    return period === this.period() && (period !== 'month' || month === this.month());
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
