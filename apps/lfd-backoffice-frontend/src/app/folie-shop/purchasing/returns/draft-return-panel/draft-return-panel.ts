import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type {
  FolieShopPurchaseOrderSummaryView,
  FolieShopSupplierView,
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
} from 'fold-ng';

import { GestureIntents } from '../../../../shared/gesture-intents';
import { PanelGesture } from '../../data/gestures';
import { PurchaseOrdersService } from '../../data/purchase-orders.service';
import { SuppliersService } from '../../data/suppliers.service';
import { SupplierReturnsService } from '../data/supplier-returns.service';

/**
 * **Commencer un retour** (`plan-stock.md`, § 4.8) : à qui, et de quelle
 * commande si on la connaît. Les deux ne changent plus ensuite. Ferme sur
 * l'identifiant du brouillon.
 *
 * **3 appels** à l'ouverture : les fournisseurs, les commandes passées et soldées.
 */
@Component({
  selector: 'app-draft-return-panel',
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
  templateUrl: './draft-return-panel.html',
  styleUrl: './draft-return-panel.scss',
})
export class DraftReturnPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(SupplierReturnsService);
  private readonly suppliersApi = inject(SuppliersService);
  private readonly ordersApi = inject(PurchaseOrdersService);
  private readonly ref = inject<FoldPanelRef<string>>(FoldPanelRef);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new PanelGesture();

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  private readonly suppliers = signal<readonly FolieShopSupplierView[]>([]);
  private readonly orders = signal<readonly FolieShopPurchaseOrderSummaryView[]>([]);
  protected readonly supplierOptions = computed(() =>
    this.suppliers().map(({ id, name }) => ({ value: id, label: name })),
  );
  readonly orderOptions = computed(() =>
    this.orders()
      .filter(({ supplierId }) => supplierId === this.supplierId())
      .map(({ id, reference }) => ({ value: id, label: reference })),
  );

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly supplierId = signal<string | null>(null);
  readonly orderId = signal<string | null>(null);
  readonly canSubmit = computed(() => this.supplierId() !== null && !this.gesture.busy());

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.state.set('loading');
    try {
      const [suppliers, placed, closed] = await Promise.all([
        this.suppliersApi.list('active'),
        this.ordersApi.list('placed'),
        this.ordersApi.list('closed'),
      ]);
      this.suppliers.set(suppliers);
      this.orders.set([...placed, ...closed]);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /** Les commandes d'un autre fournisseur ne sont pas l'origine de ces pièces. */
  chooseSupplier(id: string): void {
    this.supplierId.set(id);
    this.orderId.set(null);
  }

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const supplierId = this.supplierId();
    if (supplierId === null || !this.canSubmit()) {
      return;
    }
    const payload = { supplierId, orderId: this.orderId() };
    await this.gesture.run('Le retour n’a pas pu être commencé.', async () => {
      const { id } = await this.api.draft(payload, this.intents.keyFor(JSON.stringify(payload)));
      this.ref.close(id);
    });
  }
}
