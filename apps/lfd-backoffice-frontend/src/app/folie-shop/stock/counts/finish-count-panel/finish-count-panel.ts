import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import type { FolieShopStockCountView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldDataTableComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  type FoldTableColumn,
} from 'fold-ng';

import { PanelGesture } from '../../../purchasing/data/gestures';
import { piecesLabel } from '../../../purchasing/data/order-words';
import { CountReminder } from '../count-reminder/count-reminder';
import { type CountRow, countRows, countTotals, uncountedLabel } from '../data/count-rows';
import { gapLabel } from '../data/count-words';
import { StockCountsService } from '../data/stock-counts.service';

export interface FinishCountPanelData {
  readonly count: FolieShopStockCountView;
}

/**
 * **Finir le comptage** (`plan-stock.md`, § 5.8) : le récapitulatif des
 * écarts, ce qu'on dit de ce qui n'est pas compté, puis le geste.
 *
 * L'inventaire se relit juste avant : si un autre poste a compté entre-temps,
 * le récapitulatif change et se confirme à nouveau.
 */
@Component({
  selector: 'app-finish-count-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CountReminder,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldDataTableComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './finish-count-panel.html',
  styleUrl: './finish-count-panel.scss',
})
export class FinishCountPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'lg' };

  private readonly api = inject(StockCountsService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<FinishCountPanelData>();
  private readonly count = linkedSignal(() => this.data().count);
  readonly missingIsAbsent = signal(false);
  protected readonly changed = signal(false);

  protected readonly columns: readonly FoldTableColumn<CountRow>[] = [
    { key: 'bin', label: 'Adresse', value: (row) => row.binCode },
    { key: 'sku', label: 'Référence', value: (row) => row.sku },
    { key: 'name', label: 'Article', value: (row) => row.name },
    { key: 'counted', label: 'Compté', numeric: true, value: (row) => row.counted ?? 0 },
    { key: 'gap', label: 'Écart', numeric: true, value: (row) => gapLabel(row.gap) },
  ];
  protected readonly rowKey = (row: CountRow): string => row.key;
  protected readonly gaps = computed(() =>
    countRows(this.count(), []).filter(({ gap }) => gap !== null && gap !== 0),
  );
  private readonly totals = computed(() => countTotals(this.count()));
  protected readonly recap = computed(() => {
    const { lines, counted, added, removed } = this.totals();
    return {
      lines: `${String(counted)} sur ${String(lines)}`,
      added: piecesLabel(added),
      removed: piecesLabel(removed),
    };
  });
  protected readonly uncounted = computed(() =>
    this.totals().uncounted === 0 ? null : uncountedLabel(this.totals()),
  );
  readonly canSubmit = computed(
    () => (this.uncounted() === null || this.missingIsAbsent()) && !this.gesture.busy(),
  );

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const shown = this.count();
    const missingIsAbsent = this.uncounted() !== null && this.missingIsAbsent();
    if (!this.canSubmit()) {
      return;
    }
    await this.gesture.run('Le comptage n’a pas pu être terminé.', async () => {
      const fresh = await this.api.one(shown.id);
      if (JSON.stringify(contentOf(fresh)) !== JSON.stringify(contentOf(shown))) {
        this.count.set(fresh);
        this.missingIsAbsent.set(false);
        this.changed.set(true);
        return;
      }
      await this.api.finish(shown.id, missingIsAbsent);
      this.ref.close(true);
    });
  }
}

/** Ce que la personne a relu : le reste peut changer sans lui redemander. */
function contentOf({ status, lines, setAside }: FolieShopStockCountView): unknown {
  return [
    status,
    lines.map(({ binId, sku, counted, gap, toRecount }) => [binId, sku, counted, gap, toRecount]),
    setAside.map(({ entryId }) => entryId),
  ];
}
