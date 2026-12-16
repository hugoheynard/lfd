import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import type { FolieShopReceiptView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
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
import { articleName } from '../../data/article-name';
import { gapLabel, gapRows, type ReceiptRow, receiptTotals } from '../data/receipt-rows';
import { ReceiptsService } from '../data/receipts.service';

export interface ValidateReceiptPanelData {
  readonly receipt: FolieShopReceiptView;
}

const COLUMNS: readonly FoldTableColumn<ReceiptRow>[] = [
  { key: 'sku', label: 'Référence', value: (row) => row.sku },
  { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
  { key: 'expected', label: 'Annoncé', numeric: true, value: (row) => row.expected },
  { key: 'counted', label: 'Compté', numeric: true, value: (row) => row.good + row.damaged },
  { key: 'damaged', label: 'Dont abîmées', numeric: true, value: (row) => row.damaged },
  { key: 'gap', label: 'Écart', value: (row) => gapLabel(row.gap) },
];

/**
 * **Valider la réception** (`plan-stock.md`, § 5.6) : le récapitulatif des
 * écarts, puis le geste, définitif.
 *
 * La réception se relit juste avant de valider : si un autre poste a compté
 * entre-temps, le récapitulatif change et se confirme à nouveau. L'API valide
 * ce qu'elle a, sans dire si cela diffère de ce qu'on a relu.
 */
@Component({
  selector: 'app-validate-receipt-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDataTableComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './validate-receipt-panel.html',
  styleUrl: './validate-receipt-panel.scss',
})
export class ValidateReceiptPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'lg' };

  private readonly api = inject(ReceiptsService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<ValidateReceiptPanelData>();
  private readonly receipt = linkedSignal(() => this.data().receipt);
  readonly changed = signal(false);

  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: ReceiptRow): string => row.sku;
  protected readonly rows = computed(() => gapRows(this.receipt()));
  protected readonly totals = computed(() => {
    const { expected, good, damaged, offOrder } = receiptTotals(this.receipt());
    return {
      expected: piecesLabel(expected),
      good: piecesLabel(good),
      damaged: piecesLabel(damaged),
      offOrder: piecesLabel(offOrder),
      hasDamaged: damaged > 0,
    };
  });

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const shown = this.receipt();
    await this.gesture.run('La réception n’a pas pu être validée.', async () => {
      const fresh = await this.api.one(shown.id);
      if (JSON.stringify(contentOf(fresh)) !== JSON.stringify(contentOf(shown))) {
        this.receipt.set(fresh);
        this.changed.set(true);
        return;
      }
      await this.api.validate(shown.id);
      this.ref.close(true);
    });
  }
}

/** Ce que la personne a relu : le reste peut changer sans lui redemander. */
function contentOf({ lines, unexpected, setAside, binId }: FolieShopReceiptView): unknown {
  return [
    binId,
    lines.map(({ id, good, damaged }) => [id, good, damaged]),
    unexpected.map(({ sku, good, damaged, offOrder }) => [sku, good, damaged, offOrder]),
    setAside.map(({ scanId }) => scanId),
  ];
}
