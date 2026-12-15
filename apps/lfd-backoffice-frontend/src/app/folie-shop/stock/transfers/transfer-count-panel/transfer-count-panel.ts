import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import type { FolieShopTransferScanPhase } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { PanelGesture } from '../../../purchasing/data/gestures';
import type { BinChoice } from '../../data/stock-places';
import { isPieceCount, STOCK_PIECES_MAX } from '../../data/stock-pieces';
import { TransfersService } from '../data/transfers.service';

export interface TransferCountPanelData {
  readonly transferId: string;
  readonly phase: FolieShopTransferScanPhase;
  /** `null` : l'article reste à choisir, parmi `skus`. */
  readonly sku: string | null;
  readonly skus: readonly string[];
  /** L'adresse du prélèvement ; `null` : à choisir parmi `bins`, sauf à l'arrivée. */
  readonly bin: BinChoice | null;
  readonly bins: readonly BinChoice[];
  readonly counted: number;
}

/**
 * **Compter à la main** une ligne de transfert (`plan-stock.md`, § 5.7) : le
 * total pris à une adresse, ou arrivé. Il remplace ce que les lectures ont
 * donné.
 */
@Component({
  selector: 'app-transfer-count-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './transfer-count-panel.html',
  styleUrl: './transfer-count-panel.scss',
})
export class TransferCountPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'sm' };

  private readonly api = inject(TransfersService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<TransferCountPanelData>();
  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly sku = linkedSignal<string | null>(() => this.data().sku);
  readonly binId = linkedSignal<string | null>(() => this.data().bin?.id ?? null);
  readonly counted = linkedSignal<number | null>(() => this.data().counted);

  protected readonly max = STOCK_PIECES_MAX;
  protected readonly picking = computed(() => this.data().phase === 'picking');
  protected readonly subtitle = computed(() => {
    const { sku, bin } = this.data();
    return [sku, bin === null ? null : `adresse ${bin.code}`]
      .filter((part) => part !== null)
      .join(', ');
  });
  protected readonly skuOptions = computed(() =>
    this.data().skus.map((sku) => ({ value: sku, label: sku })),
  );
  protected readonly binOptions = computed(() =>
    this.data().bins.map(({ id, code }) => ({ value: id, label: code })),
  );
  readonly canSubmit = computed(() => {
    const { sku, bin, counted } = this.data();
    const chosen = sku === null || (this.picking() && bin === null);
    return (
      this.sku() !== null &&
      (!this.picking() || this.binId() !== null) &&
      isPieceCount(this.counted()) &&
      (chosen || this.counted() !== counted) &&
      !this.gesture.busy()
    );
  });

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const [sku, binId, quantity] = [this.sku(), this.binId(), this.counted()];
    if (sku === null || quantity === null || !this.canSubmit()) {
      return;
    }
    const { transferId } = this.data();
    await this.gesture.run('Le compté n’a pas pu être enregistré.', async () => {
      if (this.picking() && binId !== null) {
        await this.api.setPicks(transferId, [{ binId, sku, quantity }]);
      } else {
        await this.api.setCount(transferId, sku, quantity);
      }
      this.ref.close(true);
    });
  }
}
