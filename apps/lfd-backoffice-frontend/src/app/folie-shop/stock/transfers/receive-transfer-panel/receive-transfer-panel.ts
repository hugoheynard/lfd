import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import type { FolieShopTransferView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldDataTableComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldListboxComponent,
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
import type { BinChoice } from '../../data/stock-places';
import { type ProgressRow, progressRows, sameCounts, transferTotals } from '../data/transfer-rows';
import { LOSS_REASON_LABELS } from '../data/transfer-words';
import { TransfersService } from '../data/transfers.service';

export interface ReceiveTransferPanelData {
  readonly transfer: FolieShopTransferView;
  /** Les adresses de la destination ; vide si leur lecture a échoué. */
  readonly bins: readonly BinChoice[];
}

/**
 * **Clore l'arrivée d'un transfert** (`plan-stock.md`, § 5.7) : ce qui entre,
 * ce qui est perdu en route, puis le geste, définitif. Quand rien n'est
 * compté, la perte de tout se coche : ce ne peut pas être un oubli.
 */
@Component({
  selector: 'app-receive-transfer-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldDataTableComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldListboxComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './receive-transfer-panel.html',
  styleUrl: './receive-transfer-panel.scss',
})
export class ReceiveTransferPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(TransfersService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<ReceiveTransferPanelData>();
  protected readonly transfer = linkedSignal(() => this.data().transfer);
  protected readonly changed = signal(false);
  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly binId = signal<string | null>(null);
  readonly everythingLost = signal(false);

  protected readonly binOptions = computed(() =>
    this.data().bins.map(({ id, code }) => ({ value: id, label: code })),
  );
  protected readonly totals = computed(() => transferTotals(this.transfer()));
  protected readonly nothingArrived = computed(() => this.totals().counted === 0);
  protected readonly words = computed(() => {
    const { asked, counted } = this.totals();
    return {
      shipped: piecesLabel(asked),
      arrived: piecesLabel(counted),
      lost: piecesLabel(asked - counted),
    };
  });
  protected readonly missing = computed(() =>
    progressRows(this.transfer(), 'arrival', []).filter(({ gap }) => gap < 0),
  );
  protected readonly rowKey = (row: ProgressRow): string => row.sku;
  protected readonly columns: readonly FoldTableColumn<ProgressRow>[] = [
    { key: 'sku', label: 'Référence', value: (row) => row.sku },
    { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
    { key: 'quantity', label: 'Expédié', numeric: true, value: (row) => row.quantity },
    { key: 'done', label: 'Arrivé', numeric: true, value: (row) => row.done },
    { key: 'lost', label: 'Manquant', numeric: true, value: (row) => -row.gap },
    { key: 'reason', label: 'Motif', value: () => LOSS_REASON_LABELS.lost_in_transit },
  ];
  readonly canSubmit = computed(
    () => (!this.nothingArrived() || this.everythingLost()) && !this.gesture.busy(),
  );

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    if (!this.canSubmit()) {
      return;
    }
    const shown = this.transfer();
    await this.gesture.run('Le transfert n’a pas pu être réceptionné.', async () => {
      const fresh = await this.api.one(shown.id);
      if (!sameCounts(shown, fresh)) {
        this.transfer.set(fresh);
        this.changed.set(true);
        this.everythingLost.set(false);
        return;
      }
      await this.api.receive(shown.id, {
        binId: this.binId(),
        everythingLost: this.nothingArrived(),
      });
      this.ref.close(true);
    });
  }
}
