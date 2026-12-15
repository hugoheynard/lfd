import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type {
  FolieShopAwaitedShipmentView,
  FolieShopStockLocationView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { GestureIntents } from '../../../../shared/gesture-intents';
import { PanelGesture } from '../../../purchasing/data/gestures';
import { piecesLabel } from '../../../purchasing/data/order-words';
import { StockPlacePicker } from '../../stock-place-picker/stock-place-picker';
import { ReceiptsService } from '../data/receipts.service';

export interface OpenReceiptPanelData {
  readonly shipment: FolieShopAwaitedShipmentView;
  /** Les emplacements en service ; vide si leur lecture a échoué. */
  readonly locations: readonly FolieShopStockLocationView[];
}

/**
 * **Ouvrir la réception d'un conteneur** (`plan-stock.md`, § 5.6) : l'annonce
 * se recopie à cet instant. L'adresse de rangement se choisit ici, ou plus
 * tard. Rend l'identifiant de la réception.
 */
@Component({
  selector: 'app-open-receipt-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    StockPlacePicker,
  ],
  templateUrl: './open-receipt-panel.html',
  styleUrl: './open-receipt-panel.scss',
})
export class OpenReceiptPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'sm' };

  private readonly api = inject(ReceiptsService);
  private readonly ref = inject<FoldPanelRef<string>>(FoldPanelRef);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<OpenReceiptPanelData>();
  readonly binId = signal<string | null>(null);

  protected readonly pieces = computed(() => piecesLabel(this.data().shipment.pieces));
  protected readonly warehouse = computed(() =>
    this.data().locations.filter(({ id }) => id === this.data().shipment.warehouseId),
  );

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const payload = { shipmentId: this.data().shipment.id, binId: this.binId() };
    await this.gesture.run('La réception n’a pas pu être ouverte.', async () => {
      // Une autre adresse est une autre intention : la même clé serait refusée.
      const subject = `${payload.shipmentId}/${payload.binId ?? ''}`;
      const { id } = await this.api.open(payload, this.intents.keyFor(subject));
      this.ref.close(id);
    });
  }
}
