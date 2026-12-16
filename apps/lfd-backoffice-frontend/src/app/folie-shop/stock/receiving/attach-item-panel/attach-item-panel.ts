import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type OnInit,
  signal,
} from '@angular/core';
import type {
  FolieShopArticleLabelView,
  FolieShopAttachableItemView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  type FoldSelectOption,
} from 'fold-ng';

import { PanelGesture } from '../../../purchasing/data/gestures';
import { piecesLabel } from '../../../purchasing/data/order-words';
import { namedSku } from '../../data/article-name';
import { ReceiptsService } from '../data/receipts.service';

export interface AttachItemPanelData {
  readonly receiptId: string;
  readonly sku: string;
  readonly article: FolieShopArticleLabelView | null;
}

/**
 * **Rattacher une pièce non annoncée à une commande** (`plan-stock.md`,
 * § 5.6) : elle en prend le prix. Le serveur propose les commandes passées du
 * même article, chez un fournisseur du conteneur. **1 appel** à l'ouverture.
 */
@Component({
  selector: 'app-attach-item-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './attach-item-panel.html',
  styleUrl: './attach-item-panel.scss',
})
export class AttachItemPanel implements OnInit {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'sm' };

  private readonly api = inject(ReceiptsService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<AttachItemPanelData>();
  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  private readonly items = signal<readonly FolieShopAttachableItemView[]>([]);
  readonly orderItemId = signal<string | null>(null);

  protected readonly options = computed<readonly FoldSelectOption<string>[]>(() =>
    this.items().map(({ orderItemId, orderReference, supplierName, remaining }) => ({
      value: orderItemId,
      label: `${orderReference}, ${supplierName} (reste ${piecesLabel(remaining)} à expédier)`,
    })),
  );

  protected readonly subtitle = computed(() => namedSku(this.data().sku, this.data().article));

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.state.set('loading');
    try {
      const items = await this.api.attachable(this.data().receiptId, this.data().sku);
      this.items.set(items);
      this.orderItemId.set(items.length === 1 ? (items[0]?.orderItemId ?? null) : null);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const orderItemId = this.orderItemId();
    if (orderItemId === null) {
      return;
    }
    await this.gesture.run('La pièce n’a pas pu être rattachée.', async () => {
      await this.api.attach(this.data().receiptId, this.data().sku, orderItemId);
      this.ref.close(true);
    });
  }
}
