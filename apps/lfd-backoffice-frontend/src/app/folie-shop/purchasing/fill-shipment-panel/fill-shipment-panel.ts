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
  FolieShopItemToShipView,
  FolieShopShipmentLineView,
  FolieShopSupplierView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  type FoldPanelDefaults,
  FoldPanelRef,
  type FoldSelectOption,
  type FoldTableColumn,
} from 'fold-ng';

import { articleName } from '../../stock/data/article-name';
import { PanelGesture } from '../data/gestures';
import { piecesLabel } from '../data/order-words';
import { PurchaseOrdersService } from '../data/purchase-orders.service';
import { ShipmentsService } from '../data/shipments.service';
import { SuppliersService } from '../data/suppliers.service';

export interface FillShipmentPanelData {
  readonly shipmentId: string;
  readonly reference: string;
  /** Ce que le conteneur emporte déjà : l'API prend un total, pas un ajout. */
  readonly lines: readonly FolieShopShipmentLineView[];
}

const COLUMNS: readonly FoldTableColumn<FolieShopItemToShipView>[] = [
  { key: 'sku', label: 'Référence', value: (row) => row.sku },
  { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
  { key: 'order', label: 'Commande', value: (row) => row.orderReference },
  { key: 'remaining', label: 'Reste', numeric: true, value: (row) => row.remaining },
  { key: 'pieces', label: 'À ajouter', numeric: true },
];

/**
 * **Choisir dans le reste à expédier** d'un fournisseur (`plan-stock.md`,
 * § 4.4). Les articles partent un par un ; si l'un est refusé, ceux d'avant
 * sont dans le conteneur, et la liste se relit pour le montrer.
 */
@Component({
  selector: 'app-fill-shipment-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './fill-shipment-panel.html',
  styleUrl: './fill-shipment-panel.scss',
})
export class FillShipmentPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'lg' };

  private readonly orders = inject(PurchaseOrdersService);
  private readonly shipments = inject(ShipmentsService);
  private readonly suppliersApi = inject(SuppliersService);
  private readonly ref = inject<FoldPanelRef>(FoldPanelRef);
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<FillShipmentPanelData>();

  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: FolieShopItemToShipView): string => row.orderItemId;
  protected readonly suppliersState = signal<'loading' | 'error' | 'ready'>('loading');
  private readonly suppliers = signal<readonly FolieShopSupplierView[]>([]);
  protected readonly supplierId = signal<string | null>(null);
  protected readonly itemsState = signal<'idle' | 'loading' | 'error' | 'ready'>('idle');
  protected readonly items = signal<readonly FolieShopItemToShipView[]>([]);
  protected readonly chosen = signal<ReadonlyMap<string, number>>(new Map());
  /** Ce que le conteneur emporte, tenu à jour à chaque article passé. */
  private readonly carried = linkedSignal<ReadonlyMap<string, number>>(
    () => new Map(this.data().lines.map((line) => [line.orderItemId, line.pieces])),
  );

  protected readonly supplierOptions = computed<readonly FoldSelectOption<string>[]>(() =>
    this.suppliers().map(({ id, name }) => ({ value: id, label: name })),
  );
  private readonly total = computed(() =>
    [...this.chosen().values()].reduce((sum, pieces) => sum + pieces, 0),
  );
  readonly canSubmit = computed(
    () => this.total() > 0 && this.itemsState() === 'ready' && !this.gesture.busy(),
  );
  protected readonly submitLabel = computed(() =>
    this.total() === 0 ? 'Ajouter' : `Ajouter ${piecesLabel(this.total())}`,
  );
  private reading = 0;

  constructor() {
    void this.loadSuppliers();
  }

  async loadSuppliers(): Promise<void> {
    this.suppliersState.set('loading');
    try {
      this.suppliers.set(await this.suppliersApi.list('active'));
      this.suppliersState.set('ready');
    } catch {
      this.suppliersState.set('error');
    }
  }

  async chooseSupplier(id: string): Promise<void> {
    this.supplierId.set(id);
    this.chosen.set(new Map());
    await this.loadItems();
  }

  async loadItems(): Promise<void> {
    const supplierId = this.supplierId();
    if (supplierId === null) {
      return;
    }
    this.reading += 1;
    const reading = this.reading;
    this.itemsState.set('loading');
    try {
      const items = await this.orders.toShip(supplierId);
      if (reading === this.reading) {
        this.items.set(items);
        this.itemsState.set('ready');
      }
    } catch {
      if (reading === this.reading) {
        this.itemsState.set('error');
      }
    }
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected itemOf(row: FolieShopItemToShipView): FolieShopItemToShipView {
    return row;
  }

  choose(orderItemId: string, pieces: number | null): void {
    this.chosen.update((chosen) => {
      const next = new Map(chosen);
      if (pieces === null || pieces <= 0) {
        next.delete(orderItemId);
      } else {
        next.set(orderItemId, pieces);
      }
      return next;
    });
  }

  takeAll(): void {
    this.chosen.set(new Map(this.items().map((item) => [item.orderItemId, item.remaining])));
  }

  protected close(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    if (!this.canSubmit()) {
      return;
    }
    const chosen = [...this.chosen()];
    await this.gesture.run('L’article n’a pas pu être ajouté.', async () => {
      for (const [orderItemId, added] of chosen) {
        await this.load(orderItemId, added);
      }
      this.ref.close();
    });
    if (this.gesture.refusal() !== null) {
      await this.loadItems();
    }
  }

  private async load(orderItemId: string, added: number): Promise<void> {
    const total = (this.carried().get(orderItemId) ?? 0) + added;
    await this.shipments.setLine(this.data().shipmentId, orderItemId, total);
    this.carried.update((carried) => new Map(carried).set(orderItemId, total));
    this.choose(orderItemId, null);
  }
}
