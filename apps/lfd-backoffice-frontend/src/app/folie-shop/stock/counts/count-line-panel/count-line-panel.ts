import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { GestureIntents, sentOnce } from '../../../../shared/gesture-intents';
import { PanelGesture } from '../../../purchasing/data/gestures';
import { skuFrom } from '../../data/article-name';
import type { BinChoice } from '../../data/stock-places';
import { isPieceCount, STOCK_PIECES_MAX } from '../../data/stock-pieces';
import type { CountRow } from '../data/count-rows';
import { StockCountsService } from '../data/stock-counts.service';

export interface CountLinePanelData {
  readonly countId: string;
  /** `null` : l'article et l'adresse restent à désigner. */
  readonly line: CountRow | null;
  /** Les articles de l'inventaire ; `null` : il les compte tous. */
  readonly skus: readonly string[] | null;
  readonly bins: readonly BinChoice[];
}

/**
 * **Compter un article à la main** (`plan-stock.md`, § 5.8) : tout ce qu'il y
 * en a à cette adresse. Le compté remplace ce que les lectures ont donné.
 */
@Component({
  selector: 'app-count-line-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './count-line-panel.html',
  styleUrl: './count-line-panel.scss',
})
export class CountLinePanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'sm' };

  private readonly api = inject(StockCountsService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<CountLinePanelData>();
  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly sku = linkedSignal<string | null>(() => this.data().line?.sku ?? null);
  readonly binId = linkedSignal<string | null>(() => {
    const { line, bins } = this.data();
    const only = bins.length === 1 ? bins[0] : undefined;
    return line?.binId ?? only?.id ?? null;
  });
  readonly counted = linkedSignal<number | null>(() => this.data().line?.counted ?? null);

  protected readonly max = STOCK_PIECES_MAX;
  protected readonly subtitle = computed(() => {
    const { line } = this.data();
    return line === null ? '' : `${line.sku}, adresse ${line.binCode}`;
  });
  protected readonly skuOptions = computed(() =>
    (this.data().skus ?? []).map((sku) => ({ value: sku, label: sku })),
  );
  protected readonly binOptions = computed(() =>
    this.data().bins.map(({ id, code }) => ({ value: id, label: code })),
  );
  private readonly reference = computed(() => skuFrom(this.sku() ?? ''));
  protected readonly skuErrors = computed(() =>
    (this.sku() ?? '').trim() === '' || this.reference() !== null
      ? []
      : [
          {
            kind: 'sku',
            message: 'La référence commence par FS- : elle est sur la fiche produit.',
          },
        ],
  );
  /** Le même compté peut se reposer : il relit le stock, et lève un « à recompter ». */
  readonly canSubmit = computed(
    () =>
      this.reference() !== null &&
      this.binId() !== null &&
      isPieceCount(this.counted()) &&
      !this.gesture.busy(),
  );

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const [sku, binId, counted] = [this.reference(), this.binId(), this.counted()];
    if (sku === null || binId === null || counted === null || !this.canSubmit()) {
      return;
    }
    await this.gesture.run('Le compté n’a pas pu être enregistré.', async () => {
      await sentOnce(this.intents, `${binId}/${sku}/${String(counted)}`, (entryId) =>
        this.api.setCounted(this.data().countId, { entryId, binId, sku, counted }),
      );
      this.ref.close(true);
    });
  }
}
