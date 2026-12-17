import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  type AdoptionAccount,
  DEFAULT_REVENUE_GRAIN,
  type OrderAdoptionTrendView,
  type RevenueGrain,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  type FoldTableColumn,
  FoldViewToggleComponent,
} from 'fold-ng';

import { Chart } from '../../../shared/chart/chart';
import {
  dayLabel,
  percentOf,
  REVENUE_GRAIN_OPTIONS,
  revenueGrainOf,
} from '../../chiffre-d-affaires/revenue-format';
import { immediatePickupOption, teamRateOption } from '../order-adoption-chart';
import { OrderAdoptionService } from '../order-adoption.service';

type LoadState = 'loading' | 'error' | 'ready';

/** Un client dont l'équipe passe des commandes, déjà mis en mots. */
interface AccountRow {
  readonly key: string;
  readonly companyId: string | null;
  readonly name: string;
  readonly team: string;
  readonly orders: string;
  readonly rate: string;
}

const NAME: FoldTableColumn<AccountRow> = { key: 'name', label: 'Compte' };

/**
 * **L'adoption dans le temps**, au pas choisi une fois pour les deux mesures :
 * la part prise par l'équipe, et les retraits immédiats, chacune avec les
 * comptes les plus concernés sur la durée affichée.
 */
@Component({
  selector: 'app-order-adoption-trend',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Chart,
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldViewToggleComponent,
    RouterLink,
  ],
  templateUrl: './order-adoption-trend.html',
  styleUrl: './order-adoption-trend.scss',
})
export class OrderAdoptionTrend {
  private readonly api = inject(OrderAdoptionService);

  protected readonly grainOptions = REVENUE_GRAIN_OPTIONS;
  protected readonly grain = signal<RevenueGrain>(DEFAULT_REVENUE_GRAIN);
  protected readonly state = signal<LoadState>('loading');
  private readonly view = signal<OrderAdoptionTrendView | null>(null);

  protected readonly span = computed(() => {
    const points = this.view()?.points ?? [];
    const first = points[0];
    const last = points.at(-1);
    return first === undefined || last === undefined
      ? ''
      : `Commandes passées du ${dayLabel(first.from)} au ${dayLabel(last.to)}`;
  });

  protected readonly measures = computed(() => {
    const view = this.view();
    return view === null
      ? []
      : [
          {
            key: 'in_advance',
            title: 'Part prise par l’équipe, pour le lendemain ou après',
            chart: teamRateOption(view),
            accountsTitle: 'Comptes que l’équipe sert le plus',
            columns: [
              NAME,
              { key: 'team', label: 'Par l’équipe', align: 'right', value: (row) => row.team },
              { key: 'orders', label: 'Commandes', align: 'right', value: (row) => row.orders },
              { key: 'rate', label: 'Taux équipe', align: 'right', value: (row) => row.rate },
            ] satisfies FoldTableColumn<AccountRow>[],
            rows: view.accounts.inAdvance.map(accountRowOf),
          },
          {
            key: 'immediate_pickup',
            title: 'Retraits immédiats au comptoir',
            chart: immediatePickupOption(view),
            accountsTitle: 'Comptes qui y viennent le plus',
            columns: [
              NAME,
              {
                key: 'orders',
                label: 'Retraits immédiats',
                align: 'right',
                value: (row) => row.orders,
              },
            ] satisfies FoldTableColumn<AccountRow>[],
            rows: view.accounts.immediatePickup.map(accountRowOf),
          },
        ];
  });

  protected readonly rowKey = (row: AccountRow): string => row.key;
  protected readonly empty = { title: 'Aucun compte concerné sur cette durée.' };

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    const grain = this.grain();
    // Les graphes affichés restent pendant qu'un autre pas se charge : la page ne saute pas.
    if (this.view() === null) {
      this.state.set('loading');
    }
    try {
      const view = await this.api.trend(grain);
      if (grain === this.grain()) {
        this.view.set(view);
        this.state.set('ready');
      }
    } catch {
      if (grain === this.grain()) {
        this.view.set(null);
        this.state.set('error');
      }
    }
  }

  protected chooseGrain(value: string): void {
    const grain = revenueGrainOf(value);
    if (grain === null || grain === this.grain()) {
      return;
    }
    this.grain.set(grain);
    void this.load();
  }
}

function accountRowOf(account: AdoptionAccount): AccountRow {
  return {
    key: account.clientKey,
    companyId: account.companyId,
    name: account.name === '' ? 'Sans nom' : account.name,
    team: account.teamOrders.toLocaleString('fr-FR'),
    orders: account.orders.toLocaleString('fr-FR'),
    rate: percentOf(account.teamOrders, account.orders),
  };
}
