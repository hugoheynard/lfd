import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type {
  FolieShopSupplierInvoiceLineView,
  FolieShopSupplierInvoiceView,
  FolieShopUninvoicedItemView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { articleName, namedSku } from '../../../stock/data/article-name';
import { PageGestures } from '../../data/gestures';
import {
  AddInvoiceLinesPanel,
  type AddInvoiceLinesPanelData,
} from '../add-invoice-lines-panel/add-invoice-lines-panel';
import { invoiceAmount } from '../data/invoice-words';
import { SupplierInvoicesService } from '../data/supplier-invoices.service';
import {
  InvoiceLinePanel,
  type InvoiceLinePanelData,
} from '../invoice-line-panel/invoice-line-panel';

type Line = FolieShopSupplierInvoiceLineView;

const UNINVOICED_COLUMNS: readonly FoldTableColumn<FolieShopUninvoicedItemView>[] = [
  { key: 'sku', label: 'Référence', value: (row) => row.sku },
  { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
  { key: 'order', label: 'Commande', value: (row) => row.orderReference },
  { key: 'received', label: 'Reçu', numeric: true, value: (row) => row.received },
  { key: 'invoiced', label: 'Déjà facturé', numeric: true, value: (row) => row.invoiced },
  { key: 'uninvoiced', label: 'Pas facturé', numeric: true, value: (row) => row.uninvoiced },
];

/**
 * **Le rapprochement** (`plan-stock.md`, § 4.7) : article par article, le
 * commandé, le reçu, le facturé et les deux prix ; puis ce qui est reçu des
 * mêmes commandes et que la facture oublie. Une fois la facture validée, les
 * chiffres sont ceux de la validation.
 */
@Component({
  selector: 'app-invoice-lines-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
  ],
  templateUrl: './invoice-lines-card.html',
  styleUrl: './invoice-lines-card.scss',
})
export class InvoiceLinesCard {
  private readonly api = inject(SupplierInvoicesService);
  private readonly panels = inject(FoldPanelHostService);
  protected readonly gestures = new PageGestures();

  readonly invoice = input.required<FolieShopSupplierInvoiceView>();
  readonly editable = input(false);
  /** Choisir une commande se lit sous le droit des achats. */
  readonly canAdd = input(false);
  /** La facture est à relire. */
  readonly changed = output();

  protected readonly rowKey = (row: Line): string => row.orderItemId;
  protected readonly uninvoicedKey = (row: FolieShopUninvoicedItemView): string => row.orderItemId;
  protected readonly subtitle = computed(() =>
    this.invoice().status === 'validated'
      ? 'Les chiffres du jour où elle a été validée.'
      : 'Ce qu’on a commandé et reçu, en face de ce que la facture demande.',
  );
  protected readonly columns = computed<readonly FoldTableColumn<Line>[]>(() => {
    const money = (minor: number): string => invoiceAmount(minor, this.invoice());
    return [
      { key: 'sku', label: 'Référence', value: (row) => row.sku },
      { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
      { key: 'order', label: 'Commande', value: (row) => row.orderReference },
      { key: 'ordered', label: 'Commandé', numeric: true, value: (row) => row.ordered },
      { key: 'received', label: 'Reçu', numeric: true, value: (row) => row.received },
      { key: 'before', label: 'Déjà facturé', numeric: true, value: (row) => row.invoicedBefore },
      { key: 'pieces', label: 'Facturé ici', numeric: true, value: (row) => row.pieces },
      {
        key: 'orderedPrice',
        label: 'Prix commandé',
        numeric: true,
        value: (row) => money(row.orderedUnitPriceMinor),
      },
      {
        key: 'price',
        label: 'Prix facturé',
        numeric: true,
        value: (row) => money(row.unitPriceMinor),
      },
      { key: 'total', label: 'Total', numeric: true, value: (row) => money(row.totalMinor) },
      ...(this.editable() ? [{ key: 'actions', label: 'Actions' }] : []),
    ];
  });
  protected readonly uninvoicedColumns = computed<
    readonly FoldTableColumn<FolieShopUninvoicedItemView>[]
  >(() =>
    this.editable()
      ? [...UNINVOICED_COLUMNS, { key: 'actions', label: 'Actions' }]
      : UNINVOICED_COLUMNS,
  );

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected lineOf(row: Line): Line {
    return row;
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected uninvoicedOf(row: FolieShopUninvoicedItemView): FolieShopUninvoicedItemView {
    return row;
  }

  /** Le panneau peut avoir écrit avant un refus : la facture se relit toujours. */
  async add(): Promise<void> {
    await this.panels.open<AddInvoiceLinesPanelData>(AddInvoiceLinesPanel, {
      data: { invoice: this.invoice() },
    }).closed;
    this.changed.emit();
  }

  async edit(line: Line): Promise<void> {
    await this.openLine({
      ...line,
      hasAccepted: line.gaps.some(({ accepted }) => accepted !== null),
    });
  }

  async bill(item: FolieShopUninvoicedItemView): Promise<void> {
    await this.openLine({
      ...item,
      pieces: item.uninvoiced,
      unitPriceMinor: null,
      orderedUnitPriceMinor: null,
      hasAccepted: false,
    });
  }

  async remove({ orderItemId }: Line): Promise<void> {
    const done = await this.gestures.run(
      'Ligne retirée.',
      'La ligne n’a pas pu être retirée.',
      () => this.api.removeLine(this.invoice().id, orderItemId),
    );
    if (done) {
      this.changed.emit();
    }
  }

  private async openLine(
    line: Omit<InvoiceLinePanelData, 'invoice' | 'title'> &
      Pick<Line, 'sku' | 'article' | 'orderReference'>,
  ): Promise<void> {
    const { sku, article, orderReference } = line;
    const saved = await this.panels.open<InvoiceLinePanelData, true>(InvoiceLinePanel, {
      data: {
        invoice: this.invoice(),
        title: `${namedSku(sku, article)}, commande ${orderReference}`,
        orderItemId: line.orderItemId,
        pieces: line.pieces,
        unitPriceMinor: line.unitPriceMinor,
        orderedUnitPriceMinor: line.orderedUnitPriceMinor,
        hasAccepted: line.hasAccepted,
      },
    }).closed;
    if (saved === true) {
      this.changed.emit();
    }
  }
}
