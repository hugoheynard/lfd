import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import type { FolieShopTransferLineView, FolieShopTransferView } from '@lfd/backoffice-contracts';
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
import { expectedDayLabel } from '../../data/incoming-stock';
import { sameCounts } from '../data/transfer-rows';
import { routeLabel } from '../data/transfer-words';
import { TransfersService } from '../data/transfers.service';

export interface ConfirmTransferPanelData {
  readonly gesture: 'ship' | 'cancel';
  readonly transfer: FolieShopTransferView;
}

/**
 * **Expédier, ou annuler** un transfert (`plan-stock.md`, § 5.7) : le
 * récapitulatif, puis le geste, définitif. Le transfert se relit juste avant :
 * si un autre poste l'a changé, le récapitulatif se confirme à nouveau.
 */
@Component({
  selector: 'app-confirm-transfer-panel',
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
  templateUrl: './confirm-transfer-panel.html',
  styleUrl: './confirm-transfer-panel.scss',
})
export class ConfirmTransferPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(TransfersService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<ConfirmTransferPanelData>();
  protected readonly transfer = linkedSignal(() => this.data().transfer);
  protected readonly changed = signal(false);

  protected readonly shipping = computed(() => this.data().gesture === 'ship');
  protected readonly route = computed(() => routeLabel(this.transfer()));
  protected readonly pieces = computed(() =>
    piecesLabel(this.transfer().lines.reduce((sum, line) => sum + line.quantity, 0)),
  );
  protected readonly expected = computed(() => {
    const day = this.transfer().expectedArrivalOn;
    return day === null ? null : expectedDayLabel(day);
  });
  /** Ce qu'une annulation laisse à remettre en rayon. */
  protected readonly toPutBack = computed(() => {
    const { lines, unexpected } = this.transfer();
    const pieces = [...lines, ...unexpected].reduce((sum, { picked }) => sum + picked, 0);
    return pieces === 0 ? null : piecesLabel(pieces);
  });
  protected readonly rowKey = (line: FolieShopTransferLineView): string => line.sku;
  protected readonly columns: readonly FoldTableColumn<FolieShopTransferLineView>[] = [
    { key: 'sku', label: 'Référence', value: (line) => line.sku },
    { key: 'name', label: 'Article', value: (line) => articleName(line.article) },
    { key: 'quantity', label: 'Demandé', numeric: true, value: (line) => line.quantity },
    { key: 'picked', label: 'Pris', numeric: true, value: (line) => line.picked },
  ];

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const shown = this.transfer();
    const shipping = this.shipping();
    await this.gesture.run(
      shipping ? 'Le transfert n’a pas pu être expédié.' : 'Le transfert n’a pas pu être annulé.',
      async () => {
        const fresh = await this.api.one(shown.id);
        if (!sameCounts(shown, fresh)) {
          this.transfer.set(fresh);
          this.changed.set(true);
          return;
        }
        await (shipping ? this.api.ship(shown.id) : this.api.cancel(shown.id));
        this.ref.close(true);
      },
    );
  }
}
