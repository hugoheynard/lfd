import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { FolieShopStockCountView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInlineConfirmComponent,
  FoldPanelHostService,
  FoldTabPanelComponent,
  FoldTabsComponent,
  type FoldTabItem,
  type FoldTableColumn,
} from 'fold-ng';

import { GestureIntents, sentOnce } from '../../../../shared/gesture-intents';
import { PageGestures } from '../../../purchasing/data/gestures';
import type { BinChoice } from '../../data/stock-places';
import { readingsLabel } from '../../scan/data/scan-reading';
import { CountLinePanel, type CountLinePanelData } from '../count-line-panel/count-line-panel';
import { CountDesk } from '../data/count-desk';
import {
  type CountLineState,
  type CountRow,
  countRows,
  unplacedReadings,
} from '../data/count-rows';
import { gapLabel } from '../data/count-words';
import { StockCountsService } from '../data/stock-counts.service';

type LinesTab = 'all' | CountLineState;

/**
 * **Les lignes d'un inventaire** (`plan-stock.md`, § 5.8) : ce qui reste à
 * compter, ce qui l'est, ce qui se recompte. Tout se fait aussi à la main, une
 * fois les lectures de ce poste envoyées : une lecture partie après
 * s'ajouterait au compté écrit.
 */
@Component({
  selector: 'app-count-lines-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInlineConfirmComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
  ],
  templateUrl: './count-lines-card.html',
  styleUrl: './count-lines-card.scss',
})
export class CountLinesCard {
  private readonly api = inject(StockCountsService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly intents = new GestureIntents();
  protected readonly desk = inject(CountDesk);
  protected readonly gestures = new PageGestures();

  readonly count = input.required<FolieShopStockCountView>();
  /** Les adresses où cet inventaire compte. */
  readonly bins = input<readonly BinChoice[]>([]);
  readonly editable = input(false);

  readonly tab = signal<LinesTab>('all');
  private readonly all = computed(() => countRows(this.count(), this.desk.waiting()));
  protected readonly rows = computed(() => {
    const tab = this.tab();
    return tab === 'all' ? this.all() : this.all().filter(({ state }) => state === tab);
  });
  protected readonly tabs = computed<readonly FoldTabItem<LinesTab>[]>(() => {
    const many = (state: CountLineState): string =>
      String(this.all().filter((row) => row.state === state).length);
    return [
      { key: 'all', label: `Tout (${String(this.all().length)})` },
      { key: 'todo', label: `À compter (${many('todo')})` },
      { key: 'recount', label: `À recompter (${many('recount')})` },
      { key: 'counted', label: `Compté (${many('counted')})` },
    ];
  });
  protected readonly columns = computed<readonly FoldTableColumn<CountRow>[]>(() => [
    { key: 'bin', label: 'Adresse', value: (row) => row.binCode },
    { key: 'sku', label: 'Référence', value: (row) => row.sku },
    { key: 'name', label: 'Article', value: (row) => row.name },
    { key: 'expected', label: 'Attendu', numeric: true, value: (row) => row.expected },
    { key: 'counted', label: 'Compté', numeric: true },
    { key: 'gap', label: 'Écart', numeric: true, value: (row) => gapLabel(row.gap) },
    ...(this.editable() ? [{ key: 'actions', label: 'Actions' }] : []),
  ]);
  protected readonly rowKey = (row: CountRow): string => row.key;
  protected readonly unplaced = computed(() => {
    const count = unplacedReadings(this.count(), this.desk.waiting());
    return count === 0 ? null : readingsLabel(count);
  });
  protected readonly locked = computed(
    () => this.desk.holdsBack() !== null || this.gestures.busy(),
  );

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected rowOf(row: CountRow): CountRow {
    return row;
  }

  /** @param row la ligne à corriger ; `null` : un article ou une adresse à désigner. */
  async correct(row: CountRow | null): Promise<void> {
    if (this.locked()) {
      return;
    }
    const { id, scope, lines } = this.count();
    const named = new Map(lines.map(({ sku, article }) => [sku, article]));
    await this.panels.open<CountLinePanelData, true>(CountLinePanel, {
      data: {
        countId: id,
        line: row,
        choices:
          scope.kind === 'items'
            ? scope.skus.map((sku) => ({ sku, article: named.get(sku) ?? null }))
            : null,
        bins: this.bins(),
      },
    }).closed;
    // Même fermé sans enregistrer : la réponse a pu se perdre.
    await this.desk.refresh();
  }

  /** Remet la ligne à zéro : ce qui y était compté ne veut plus rien dire. */
  async recount({ key, binId, sku }: CountRow): Promise<void> {
    if (this.locked()) {
      return;
    }
    await this.gestures.run('Ligne remise à zéro.', 'La ligne n’a pas pu être remise à zéro.', () =>
      sentOnce(this.intents, key, (entryId) =>
        this.api.recount(this.count().id, { entryId, binId, sku }),
      ),
    );
    await this.desk.refresh();
    const line = this.desk.count()?.lines.find((one) => one.binId === binId && one.sku === sku);
    if (line?.counted === null) {
      // Réponse perdue, geste passé : la prochaine remise à zéro en est une autre.
      this.intents.done(key);
    }
  }
}
