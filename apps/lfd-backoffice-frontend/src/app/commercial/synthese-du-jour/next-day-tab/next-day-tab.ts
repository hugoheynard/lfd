import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { DayOrderMixView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { dayLabel } from '../../cockpit/cockpit-bar/tomorrow-orders';
import { isoDay, shiftDay } from '../../../production/previsionnel/previsionnel-range';
import { DailySummaryService } from '../daily-summary.service';
import { NewAccounts } from '../new-accounts/new-accounts';
import { RegularAbsentees } from '../regular-absentees/regular-absentees';
import { deltaLabel, orderMixRows, type OrderMixTableRow } from '../order-mix-rows';

const DAYS_IN_WEEK = 7;

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **L'onglet J+1** : les commandes du lendemain par point de retrait /
 * livraison et par clientèle, comparées à la veille (la continuité au jour le
 * jour) et au même jour de la semaine d'avant (un mardi contre un mardi). Le compte suit la règle
 * du fournil : son total est le « demain » du tableau de bord.
 */
@Component({
  selector: 'app-next-day-tab',
  imports: [
    FoldButtonComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    NewAccounts,
    RegularAbsentees,
  ],
  templateUrl: './next-day-tab.html',
  styleUrl: './next-day-tab.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NextDayTab {
  private readonly api = inject(DailySummaryService);

  /** Demain, depuis la date LOCALE de l'équipe (même calcul que le tableau de bord). */
  protected readonly day = shiftDay(isoDay(new Date()), 1);
  protected readonly dayBeforeDay = shiftDay(this.day, -1);
  protected readonly lastWeekDay = shiftDay(this.day, -DAYS_IN_WEEK);
  protected readonly dayLabel = dayLabel(this.day);
  protected readonly lastWeekLabel = dayLabel(this.lastWeekDay);

  protected readonly state = signal<LoadState>('loading');
  private readonly mix = signal<DayOrderMixView | null>(null);
  private readonly dayBefore = signal<DayOrderMixView | null>(null);
  private readonly lastWeek = signal<DayOrderMixView | null>(null);

  protected readonly rows = computed<readonly OrderMixTableRow[]>(() => {
    const mix = this.mix();
    return mix === null
      ? []
      : orderMixRows(mix, { dayBefore: this.dayBefore(), lastWeek: this.lastWeek() });
  });
  /** La colonne « Non dite » n'apparaît que si une commande en a besoin. */
  protected readonly columns = computed<readonly FoldTableColumn<OrderMixTableRow>[]>(() => [
    { key: 'label', label: 'Mode' },
    { key: 'pro', label: 'Pro', numeric: true, width: '6rem' },
    { key: 'public', label: 'Particulier', numeric: true, width: '7rem' },
    ...((this.mix()?.total.unknown ?? 0) > 0
      ? [{ key: 'unknown', label: 'Non dite', numeric: true, width: '6rem' } as const]
      : []),
    { key: 'total', label: 'Total', numeric: true, width: '6rem' },
    { key: 'dayBefore', label: 'Veille', numeric: true, width: '7rem' },
    { key: 'lastWeek', label: 'Sem. préc.', numeric: true, width: '8rem' },
  ]);
  protected readonly rowKey = (row: OrderMixTableRow): string => row.key;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const [mix, dayBefore, lastWeek] = await Promise.all([
        this.api.orderMix(this.day),
        // Les comparaisons sont un complément : leur échec n'empêche pas le jour.
        this.api.orderMix(this.dayBeforeDay).catch(() => null),
        this.api.orderMix(this.lastWeekDay).catch(() => null),
      ]);
      this.mix.set(mix);
      this.dayBefore.set(dayBefore);
      this.lastWeek.set(lastWeek);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected readonly delta = deltaLabel;
}
