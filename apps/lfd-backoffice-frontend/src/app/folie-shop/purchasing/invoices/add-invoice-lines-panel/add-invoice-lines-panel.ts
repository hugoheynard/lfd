import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  type OnInit,
  signal,
} from '@angular/core';
import type {
  FolieShopPurchaseOrderSummaryView,
  FolieShopSupplierInvoiceView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  type FoldTableColumn,
} from 'fold-ng';

import { articleName } from '../../../stock/data/article-name';
import { PanelGesture } from '../../data/gestures';
import { minorUnitsErrors, minorUnitsField } from '../../data/minor-units';
import { ORDER_STATUS_LABELS } from '../../data/order-words';
import { PurchaseOrdersService } from '../../data/purchase-orders.service';
import { PurchasingValueService } from '../../data/purchasing-value.service';
import {
  type InvoiceableRow,
  invoiceableRows,
  type LineDraft,
  typedLines,
} from '../data/invoiceable-rows';
import { SupplierInvoicesService } from '../data/supplier-invoices.service';

export interface AddInvoiceLinesPanelData {
  readonly invoice: FolieShopSupplierInvoiceView;
}

/**
 * **Rattacher la facture à une commande** (`plan-stock.md`, § 4.7) : ses
 * articles, le commandé et le reçu sous les yeux, le prix de la commande
 * repris. Les lignes partent une par une ; si l'une est refusée, celles d'avant
 * sont sur la facture.
 *
 * **2 appels** à l'ouverture (les commandes passées, les soldées), 2 de plus
 * par commande choisie : ses articles, ses prix.
 */
@Component({
  selector: 'app-add-invoice-lines-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './add-invoice-lines-panel.html',
  styleUrl: './add-invoice-lines-panel.scss',
})
export class AddInvoiceLinesPanel implements OnInit {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'xl' };

  private readonly api = inject(SupplierInvoicesService);
  private readonly ordersApi = inject(PurchaseOrdersService);
  private readonly values = inject(PurchasingValueService);
  private readonly ref = inject<FoldPanelRef>(FoldPanelRef);
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<AddInvoiceLinesPanelData>();

  protected readonly ordersState = signal<'loading' | 'error' | 'ready'>('loading');
  private readonly orders = signal<readonly FolieShopPurchaseOrderSummaryView[]>([]);
  protected readonly orderOptions = computed(() =>
    this.orders().map(({ id, reference, status }) => ({
      value: id,
      label: `${reference}, ${ORDER_STATUS_LABELS[status].toLowerCase()}`,
    })),
  );
  readonly orderId = signal<string | null>(null);
  protected readonly itemsState = signal<'idle' | 'loading' | 'error' | 'ready'>('idle');
  private readonly items = signal<readonly InvoiceableRow[]>([]);
  /** Ce qui est déjà sur la facture se corrige sur sa ligne, pas ici. */
  private readonly onInvoice = linkedSignal<ReadonlySet<string>>(
    () => new Set(this.data().invoice.lines.map(({ orderItemId }) => orderItemId)),
  );
  readonly rows = computed(() =>
    this.items().filter(({ orderItemId }) => !this.onInvoice().has(orderItemId)),
  );
  private readonly typed = signal<ReadonlyMap<string, LineDraft>>(new Map());

  protected readonly rowKey = (row: InvoiceableRow): string => row.orderItemId;
  protected readonly columns = computed<readonly FoldTableColumn<InvoiceableRow>[]>(() => [
    { key: 'sku', label: 'Référence', value: (row) => row.sku },
    { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
    { key: 'ordered', label: 'Commandé', numeric: true, value: (row) => row.ordered },
    { key: 'received', label: 'Reçu', numeric: true, value: (row) => row.received },
    { key: 'pieces', label: 'Pièces facturées', numeric: true },
    { key: 'price', label: `Prix d’une pièce (${this.data().invoice.currencyCode})` },
  ]);
  private readonly exponent = computed(() => this.data().invoice.currencyExponent);
  private readonly lines = computed(() => typedLines(this.rows(), this.typed(), this.exponent()));
  readonly canSubmit = computed(
    () => (this.lines()?.length ?? 0) > 0 && this.itemsState() === 'ready' && !this.gesture.busy(),
  );
  protected readonly submitLabel = computed(() => {
    const count = this.lines()?.length ?? 0;
    return count < 2 ? 'Ajouter à la facture' : `Ajouter ${String(count)} lignes`;
  });
  private reading = 0;

  ngOnInit(): void {
    void this.loadOrders();
  }

  async loadOrders(): Promise<void> {
    const { supplierId, currencyCode } = this.data().invoice;
    this.ordersState.set('loading');
    try {
      const [placed, closed] = await Promise.all([
        this.ordersApi.list('placed'),
        this.ordersApi.list('closed'),
      ]);
      this.orders.set(
        [...placed, ...closed].filter(
          (order) => order.supplierId === supplierId && order.currencyCode === currencyCode,
        ),
      );
      this.ordersState.set('ready');
    } catch {
      this.ordersState.set('error');
    }
  }

  async chooseOrder(id: string): Promise<void> {
    this.orderId.set(id);
    this.typed.set(new Map());
    await this.loadItems();
  }

  async loadItems(): Promise<void> {
    const id = this.orderId();
    if (id === null) {
      return;
    }
    this.reading += 1;
    const reading = this.reading;
    this.itemsState.set('loading');
    try {
      const [order, pricing] = await Promise.all([
        this.ordersApi.one(id),
        this.values.pricingOf(id),
      ]);
      if (reading === this.reading) {
        this.items.set(invoiceableRows(order, pricing));
        this.itemsState.set('ready');
      }
    } catch {
      if (reading === this.reading) {
        this.itemsState.set('error');
      }
    }
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected rowOf(row: InvoiceableRow): InvoiceableRow {
    return row;
  }

  protected piecesOf({ orderItemId }: InvoiceableRow): number | null {
    return this.typed().get(orderItemId)?.pieces ?? null;
  }

  protected priceOf(row: InvoiceableRow): string {
    return (
      this.typed().get(row.orderItemId)?.price ??
      (row.unitPriceMinor === null ? '' : minorUnitsField(row.unitPriceMinor, this.exponent()))
    );
  }

  protected errorsOf(row: InvoiceableRow): ReturnType<typeof minorUnitsErrors> {
    return minorUnitsErrors(this.priceOf(row), this.exponent());
  }

  edit(row: InvoiceableRow, change: Partial<LineDraft>): void {
    const draft = { pieces: this.piecesOf(row), price: this.priceOf(row), ...change };
    this.typed.update((typed) => new Map(typed).set(row.orderItemId, draft));
  }

  /** Le cas courant : la facture demande ce qui est arrivé. */
  takeReceived(): void {
    for (const row of this.rows().filter(({ received }) => received > 0)) {
      this.edit(row, { pieces: row.received });
    }
  }

  protected close(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const lines = this.lines();
    if (lines === null || !this.canSubmit()) {
      return;
    }
    await this.gesture.run('La ligne n’a pas pu être ajoutée.', async () => {
      for (const { orderItemId, ...line } of lines) {
        await this.api.setLine(this.data().invoice.id, orderItemId, line);
        this.onInvoice.update((known) => new Set(known).add(orderItemId));
      }
      this.ref.close();
    });
  }
}
