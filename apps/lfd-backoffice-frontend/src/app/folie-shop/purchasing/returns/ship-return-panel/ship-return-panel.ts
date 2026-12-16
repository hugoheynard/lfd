import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import type {
  FolieShopSupplierReturnLineView,
  FolieShopSupplierReturnView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDataTableComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  type FoldTableColumn,
} from 'fold-ng';

import { articleName } from '../../../stock/data/article-name';
import { PanelGesture } from '../../data/gestures';
import { piecesLabel } from '../../data/order-words';
import { RETURN_REASON_LABELS, returnLineKey, sameDeparture } from '../data/return-words';
import { SupplierReturnsService } from '../data/supplier-returns.service';

export interface ShipReturnPanelData {
  readonly supplierReturn: FolieShopSupplierReturnView;
}

/**
 * **Expédier un retour** (`plan-stock.md`, § 4.8) : le récapitulatif, puis le
 * geste, sans retour possible. Le retour se relit juste avant : s'il a changé
 * depuis, le récapitulatif change et se confirme à nouveau. Ferme sur `true`.
 */
@Component({
  selector: 'app-ship-return-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDataTableComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './ship-return-panel.html',
  styleUrl: './ship-return-panel.scss',
})
export class ShipReturnPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'lg' };

  private readonly api = inject(SupplierReturnsService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<ShipReturnPanelData>();
  protected readonly shown = linkedSignal(() => this.data().supplierReturn);
  readonly changed = signal(false);

  protected readonly pieces = computed(() => piecesLabel(this.shown().pieces));
  protected readonly rowKey = returnLineKey;
  protected readonly columns: readonly FoldTableColumn<FolieShopSupplierReturnLineView>[] = [
    { key: 'sku', label: 'Référence', value: (line) => line.sku },
    { key: 'name', label: 'Article', value: (line) => articleName(line.article) },
    {
      key: 'place',
      label: 'D’où',
      value: (line) => `${line.locationName}, ${line.binCode}`,
    },
    { key: 'pieces', label: 'Pièces', numeric: true, value: (line) => line.pieces },
    { key: 'reason', label: 'Motif', value: (line) => RETURN_REASON_LABELS[line.reason] },
  ];

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const shown = this.shown();
    await this.gesture.run('Le retour n’a pas pu être expédié.', async () => {
      const fresh = await this.api.one(shown.id);
      if (!sameDeparture(shown, fresh)) {
        this.shown.set(fresh);
        this.changed.set(true);
        return;
      }
      await this.api.ship(shown.id);
      this.ref.close(true);
    });
  }
}
