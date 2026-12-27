import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { OrderRhythmClient, OrderRhythmView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInfoComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldViewToggleComponent,
  type FoldTableColumn,
  type FoldTableSort,
} from 'fold-ng';

import { dayLabel } from '../../chiffre-d-affaires/revenue-format';
import { OrderHoursHeatmap } from '../order-hours-heatmap/order-hours-heatmap';
import {
  activityOf,
  activityOptions,
  activityValue,
  habitLabel,
  PERIOD_OPTIONS,
  periodOf,
  SOURCE_OPTIONS,
  sortedClients,
  sourceOf,
  type OrderRhythmFilters,
} from '../order-rhythm-format';
import { OrderRhythmService } from '../order-rhythm.service';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Analytics › Heures et régularité** — quand les clients pros commandent, et
 * lesquels ont un rythme (`documentation/commandes/heures-et-regularite.md`).
 */
@Component({
  selector: 'app-order-rhythm-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInfoComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldViewToggleComponent,
    OrderHoursHeatmap,
  ],
  templateUrl: './order-rhythm-page.html',
  styleUrl: './order-rhythm-page.scss',
})
export class OrderRhythmPage {
  private readonly api = inject(OrderRhythmService);
  private readonly router = inject(Router);

  protected readonly periodOptions = PERIOD_OPTIONS;
  protected readonly sourceOptions = SOURCE_OPTIONS;
  protected readonly filters = signal<OrderRhythmFilters>({
    period: '90',
    source: 'client',
    activity: null,
  });
  protected readonly state = signal<LoadState>('loading');
  protected readonly view = signal<OrderRhythmView | null>(null);
  protected readonly sort = signal<FoldTableSort>({ key: 'score', dir: 'desc' });

  protected readonly activities = computed(() => activityOptions(this.view()));
  protected readonly activity = computed(() => activityValue(this.filters().activity));
  protected readonly clients = computed(() =>
    sortedClients(this.view()?.clients ?? [], this.sort()),
  );
  protected readonly span = computed(() => {
    const view = this.view();
    return view === null
      ? ''
      : `${view.orders} commandes passées du ${dayLabel(view.span.from)} au ${dayLabel(view.span.to)}, à l’heure de Paris`;
  });

  protected readonly columns: readonly FoldTableColumn<OrderRhythmClient>[] = [
    { key: 'name', label: 'Client', sortable: true },
    { key: 'score', label: 'Régularité', numeric: true, sortable: true, width: '8rem' },
    { key: 'habit', label: 'Jours habituels', width: '10rem', value: habitLabel },
    {
      key: 'usualHour',
      label: 'Heure habituelle',
      width: '9rem',
      value: (client) => `vers ${client.usualHour} h`,
    },
    {
      key: 'orders',
      label: 'Commandes',
      numeric: true,
      sortable: true,
      width: '8rem',
      value: (client) => client.orders,
    },
    {
      key: 'lastOrderDay',
      label: 'Dernière',
      sortable: true,
      width: '8rem',
      value: (client) => dayLabel(client.lastOrderDay),
    },
  ];
  protected readonly rowKey = (client: OrderRhythmClient): string => client.companyId;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    const filters = this.filters();
    if (this.view() === null) this.state.set('loading');
    try {
      const view = await this.api.read(filters);
      // Un autre filtre a été choisi entre-temps : sa réponse à lui fera foi.
      if (filters !== this.filters()) return;
      this.view.set(view);
      this.state.set('ready');
    } catch {
      if (filters !== this.filters()) return;
      this.view.set(null);
      this.state.set('error');
    }
  }

  protected choosePeriod(value: string): void {
    const period = periodOf(value);
    if (period !== null) this.choose({ period });
  }

  protected chooseSource(value: string): void {
    const source = sourceOf(value);
    if (source !== null) this.choose({ source });
  }

  protected chooseActivity(value: string): void {
    this.choose({ activity: activityOf(value) });
  }

  private choose(change: Partial<OrderRhythmFilters>): void {
    this.filters.update((filters) => ({ ...filters, ...change }));
    void this.load();
  }

  /** Le même en-tête renverse le tri ; un nouveau part du plus grand, le nom de A. */
  protected sortBy(key: string): void {
    this.sort.update((sort) =>
      sort.key === key
        ? { key, dir: sort.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: key === 'name' ? 'asc' : 'desc' },
    );
  }

  protected open(client: OrderRhythmClient): void {
    void this.router.navigate(['/comptes-clients', client.companyId]);
  }
}
