import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { FolieEventDashboardView } from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import { FoldCardComponent, FoldElementTitleComponent, FoldMeterComponent } from 'fold-ng';

import { fillingRate, growthOf } from '../data/week';

/** **Les trois chiffres de la semaine** : remplissage, billets pris, encaissé. */
@Component({
  selector: 'app-fe-sales-growth-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldCardComponent, FoldElementTitleComponent, FoldMeterComponent],
  templateUrl: './sales-growth-card.html',
  styleUrl: './sales-growth-card.scss',
})
export class SalesGrowthCard {
  readonly dashboard = input.required<FolieEventDashboardView>();

  protected readonly filling = computed(() => {
    const { taken, capacity } = this.dashboard().filling;
    return { taken, capacity, rate: fillingRate(taken, capacity) };
  });
  protected readonly tickets = computed(() => {
    const { sales } = this.dashboard();
    if (sales === null) {
      return null;
    }
    const { all, paid, free, offered } = sales.current.tickets;
    return {
      count: all,
      detail: `${paid} payés, ${free} gratuits, ${offered} invitations`,
      growth: growthOf(all, sales.previous.tickets.all, sales.sameHour),
    };
  });
  protected readonly collected = computed(() => {
    const { sales } = this.dashboard();
    if (sales === null) {
      return null;
    }
    const now = sales.current.collectedCents;
    return {
      amount: formatCents(now),
      growth: growthOf(now, sales.previous.collectedCents, sales.sameHour),
    };
  });
}
