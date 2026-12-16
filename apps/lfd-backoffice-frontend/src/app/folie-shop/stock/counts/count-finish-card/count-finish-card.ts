import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { FolieShopStockCountView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDangerZoneComponent,
  FoldElementTitleComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { NotifyService } from '../../../../notify.service';
import { PageGestures } from '../../../purchasing/data/gestures';
import { CountDesk } from '../data/count-desk';
import { countTotals, finishBlockers, uncountedLabel } from '../data/count-rows';
import { StockCountsService } from '../data/stock-counts.service';
import {
  FinishCountPanel,
  type FinishCountPanelData,
} from '../finish-count-panel/finish-count-panel';

/**
 * **Finir, ou abandonner** (`plan-stock.md`, § 5.8). Une lecture encore sur ce
 * poste, celle d'une autre personne comprise, retient les deux : elle
 * n'entrerait plus dans un inventaire fini.
 */
@Component({
  selector: 'app-count-finish-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDangerZoneComponent,
    FoldElementTitleComponent,
  ],
  templateUrl: './count-finish-card.html',
  styleUrl: './count-finish-card.scss',
})
export class CountFinishCard {
  private readonly api = inject(StockCountsService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly notify = inject(NotifyService);
  protected readonly desk = inject(CountDesk);
  protected readonly gestures = new PageGestures();

  readonly count = input.required<FolieShopStockCountView>();

  protected readonly counting = computed(() => this.count().status === 'counting');
  readonly blockers = computed(() => finishBlockers(this.count(), this.desk.holdsBack()));
  protected readonly uncounted = computed(() => {
    const totals = countTotals(this.count());
    return totals.uncounted === 0 ? null : uncountedLabel(totals);
  });
  protected readonly checking = signal(false);

  /** Relit d'abord : un autre poste a pu compter depuis. */
  async finish(): Promise<void> {
    if (this.blockers().length > 0 || this.checking()) {
      return;
    }
    this.checking.set(true);
    try {
      await this.desk.refresh();
    } finally {
      this.checking.set(false);
    }
    const count = this.desk.count();
    if (
      count === null ||
      count.status !== 'counting' ||
      finishBlockers(count, this.desk.holdsBack()).length > 0
    ) {
      return;
    }
    const done = await this.panels.open<FinishCountPanelData, true>(FinishCountPanel, {
      data: { count },
    }).closed;
    // Même fermé sans finir : la réponse a pu se perdre, ou un autre poste compter.
    await this.desk.refresh();
    if (done === true) {
      this.notify.success(
        this.desk.count()?.status === 'pending_approval'
          ? 'Comptage terminé : une autre personne doit l’approuver.'
          : 'Comptage terminé.',
      );
    }
  }

  async cancel(): Promise<void> {
    if (this.desk.holdsBack() !== null) {
      return;
    }
    await this.gestures.run(
      'Inventaire abandonné : le stock n’a pas changé.',
      'L’inventaire n’a pas pu être abandonné.',
      () => this.api.cancel(this.count().id),
    );
    await this.desk.refresh();
  }
}
