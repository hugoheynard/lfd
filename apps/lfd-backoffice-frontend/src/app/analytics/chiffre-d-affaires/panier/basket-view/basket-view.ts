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
  type BasketClientele,
  type BasketGrain,
  type BasketReportView,
  type BasketTrendView,
  DEFAULT_BASKET_GRAIN,
  type RevenuePeriodKey,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInfoComponent,
  FoldLoadingStateComponent,
  type FoldViewToggleOption,
  FoldViewToggleComponent,
} from 'fold-ng';
import { formatCents } from '@lfd/b2b-ui/order';

import { Chart } from '../../../../shared/chart/chart';
import { dayLabel } from '../../revenue-format';
import {
  basketFamiliesOption,
  basketFlowOption,
  basketTiersOption,
  basketTrendOption,
  type FamilyMeasure,
} from '../basket-charts';
import { BasketFamilies } from '../basket-families/basket-families';
import {
  ALL_CLIENTELES,
  BASKET_CLIENTELE_OPTIONS,
  BASKET_GRAIN_OPTIONS,
  basketClienteleOf,
  basketGrainOf,
  familyColorsOf,
  familyKeyOf,
} from '../basket-format';
import { BasketProducts } from '../basket-products/basket-products';
import { BasketService } from '../basket.service';

type LoadState = 'loading' | 'error' | 'ready';
type FlowSide = 'current' | 'previous';

const MEASURE_OPTIONS: readonly FoldViewToggleOption[] = [
  { value: 'euros', label: 'En euros' },
  { value: 'share', label: 'En part du panier' },
];

const SIDE_OPTIONS: readonly FoldViewToggleOption[] = [
  { value: 'previous', label: 'Période d’avant' },
  { value: 'current', label: 'Période' },
];

/**
 * **Le panier moyen, déplié** (`documentation/commandes/le-panier-moyen.md`) :
 * est-ce que ça monte, quelles familles le portent, dans quels paniers elles
 * finissent, et les tailles de commande.
 *
 * L'évolution a sa propre fenêtre (8 semaines ou 12 mois), comme les barres du
 * CA ; les flux et les articles suivent la période de la page.
 */
@Component({
  selector: 'app-basket-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BasketFamilies,
    BasketProducts,
    Chart,
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInfoComponent,
    FoldLoadingStateComponent,
    FoldViewToggleComponent,
  ],
  templateUrl: './basket-view.html',
  styleUrl: './basket-view.scss',
})
export class BasketView {
  private readonly api = inject(BasketService);

  readonly period = input.required<RevenuePeriodKey>();
  /** Un mois passé, `AAAA-MM` ; `null` : le mois en cours. */
  readonly month = input<string | null>(null);

  protected readonly clienteleOptions = BASKET_CLIENTELE_OPTIONS;
  protected readonly grainOptions = BASKET_GRAIN_OPTIONS;
  protected readonly measureOptions = MEASURE_OPTIONS;
  protected readonly sideOptions = SIDE_OPTIONS;

  protected readonly clientele = signal<BasketClientele | null>(null);
  protected readonly clienteleValue = computed(() => this.clientele() ?? ALL_CLIENTELES);
  protected readonly grain = signal<BasketGrain>(DEFAULT_BASKET_GRAIN);
  protected readonly measure = signal<FamilyMeasure>('euros');
  protected readonly side = signal<FlowSide>('current');
  protected readonly family = signal<string | null>(null);

  protected readonly trendState = signal<LoadState>('loading');
  protected readonly reportState = signal<LoadState>('loading');
  protected readonly trend = signal<BasketTrendView | null>(null);
  protected readonly report = signal<BasketReportView | null>(null);
  /** Le rang de la dernière demande : une réponse plus ancienne se jette. */
  private trendAsk = 0;
  private reportAsk = 0;

  protected readonly colors = computed(() =>
    familyColorsOf([...(this.trend()?.families ?? []), ...(this.report()?.families ?? [])]),
  );
  protected readonly hasOrders = computed(() =>
    (this.trend()?.points ?? []).some((point) => point.orders > 0),
  );
  protected readonly trendChart = computed(() => {
    const trend = this.trend();
    return trend === null ? null : basketTrendOption(trend);
  });
  protected readonly familiesChart = computed(() => {
    const trend = this.trend();
    return trend === null ? null : basketFamiliesOption(trend, this.measure(), this.colors());
  });
  protected readonly tiersChart = computed(() => {
    const trend = this.trend();
    return trend === null ? null : basketTiersOption(trend);
  });

  private readonly shownPeriod = computed(() => this.report()?.[this.side()] ?? null);
  protected readonly flowChart = computed(() => {
    const period = this.shownPeriod();
    return period === null
      ? null
      : basketFlowOption(period, this.report()?.families ?? [], this.colors());
  });
  protected readonly flowSubtitle = computed(() => {
    const period = this.shownPeriod();
    if (period === null) {
      return '';
    }
    const basket =
      period.averageHtCents === null
        ? 'aucune commande'
        : `panier moyen ${formatCents(period.averageHtCents)}`;
    return `Du ${dayLabel(period.from)} au ${dayLabel(period.to)}, ${basket}`;
  });

  protected readonly familyName = computed(() => {
    const families = [...(this.trend()?.families ?? []), ...(this.report()?.families ?? [])];
    return families.find((family) => familyKeyOf(family.familyId) === this.family())?.name ?? null;
  });
  protected readonly productsSpan = computed(() => {
    const report = this.report();
    return report === null
      ? ''
      : `Du ${dayLabel(report.current.from)} au ${dayLabel(report.current.to)}, comparé du ` +
          `${dayLabel(report.previous.from)} au ${dayLabel(report.previous.to)}`;
  });

  constructor() {
    effect(() => {
      this.grain();
      this.clientele();
      untracked(() => void this.loadTrend());
    });
    effect(() => {
      this.period();
      this.month();
      this.clientele();
      untracked(() => void this.loadReport());
    });
  }

  protected async loadTrend(): Promise<void> {
    const ask = ++this.trendAsk;
    // Les diagrammes affichés restent pendant qu'un autre réglage se charge.
    if (this.trend() === null) {
      this.trendState.set('loading');
    }
    try {
      const trend = await this.api.trend(this.grain(), this.clientele());
      if (ask === this.trendAsk) {
        this.trend.set(trend);
        this.trendState.set('ready');
      }
    } catch {
      if (ask === this.trendAsk) {
        this.trend.set(null);
        this.trendState.set('error');
      }
    }
  }

  protected async loadReport(): Promise<void> {
    const ask = ++this.reportAsk;
    if (this.report() === null) {
      this.reportState.set('loading');
    }
    try {
      const report = await this.api.report(this.period(), this.month(), this.clientele());
      if (ask === this.reportAsk) {
        this.report.set(report);
        this.reportState.set('ready');
      }
    } catch {
      if (ask === this.reportAsk) {
        this.report.set(null);
        this.reportState.set('error');
      }
    }
  }

  protected chooseClientele(value: string): void {
    this.clientele.set(basketClienteleOf(value));
  }

  protected chooseGrain(value: string): void {
    this.grain.set(basketGrainOf(value) ?? this.grain());
  }

  protected chooseMeasure(value: string): void {
    this.measure.set(value === 'share' ? 'share' : 'euros');
  }

  protected chooseSide(value: string): void {
    this.side.set(value === 'previous' ? 'previous' : 'current');
  }

  /** Un second clic sur la même famille referme ses articles. */
  protected pickFamily(key: string): void {
    this.family.update((open) => (open === key ? null : key));
  }
}
