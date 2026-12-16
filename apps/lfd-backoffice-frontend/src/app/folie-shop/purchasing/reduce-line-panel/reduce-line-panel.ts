import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { FolieShopPurchaseOrderItemView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  type FoldPanelDefaults,
  FoldPanelRef,
} from 'fold-ng';

import { namedSku } from '../../stock/data/article-name';
import { PanelGesture } from '../data/gestures';
import { piecesLabel } from '../data/order-words';
import { PurchaseOrdersService } from '../data/purchase-orders.service';

export interface ReduceLinePanelData {
  readonly orderId: string;
  readonly orderReference: string;
  readonly lineId: string;
  readonly item: FolieShopPurchaseOrderItemView;
}

/**
 * **Réduire un article d'une commande passée** (`plan-stock.md`, § 4.3) :
 * « le fournisseur ne livrera que 80 ». On saisit la quantité finale, comme
 * l'API la prend. Le bouton la redit : la baisse est sans retour.
 */
@Component({
  selector: 'app-reduce-line-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './reduce-line-panel.html',
  styleUrl: './reduce-line-panel.scss',
})
export class ReduceLinePanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'sm' };

  private readonly api = inject(PurchaseOrdersService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<ReduceLinePanelData>();
  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly pieces = signal<number | null>(null);

  protected readonly subtitle = computed(() => {
    const { item, orderReference } = this.data();
    return `${namedSku(item.sku, item.article)}, commande ${orderReference}`;
  });
  protected readonly ordered = computed(() => piecesLabel(this.data().item.pieces));
  protected readonly hint = computed(() => {
    const { shipped } = this.data().item;
    return shipped === 0
      ? 'Zéro s’il n’en livrera aucune.'
      : `Au moins ${String(shipped)} : elles sont déjà expédiées.`;
  });
  readonly canSubmit = computed(() => {
    const pieces = this.pieces();
    return pieces !== null && pieces < this.data().item.pieces && !this.gesture.busy();
  });
  protected readonly submitLabel = computed(() => {
    const pieces = this.pieces();
    return pieces === null ? 'Réduire' : `Réduire à ${piecesLabel(pieces)}`;
  });

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const pieces = this.pieces();
    if (pieces === null || !this.canSubmit()) {
      return;
    }
    const { orderId, lineId, item } = this.data();
    await this.gesture.run('La quantité n’a pas pu être réduite.', async () => {
      await this.api.reduceLine(orderId, lineId, { sku: item.sku, pieces });
      this.ref.close(true);
    });
  }
}
