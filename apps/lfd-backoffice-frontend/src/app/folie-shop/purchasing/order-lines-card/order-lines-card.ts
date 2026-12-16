import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type {
  FolieShopPurchaseOrderItemView,
  FolieShopPurchaseOrderLineView,
  FolieShopPurchaseOrderView,
} from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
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

import { articleName } from '../../stock/data/article-name';
import { AddOrderLine } from '../add-order-line/add-order-line';
import { PageGestures } from '../data/gestures';
import { piecesLabel } from '../data/order-words';
import { PurchaseOrdersService } from '../data/purchase-orders.service';
import { ReduceLinePanel, type ReduceLinePanelData } from '../reduce-line-panel/reduce-line-panel';

/** Un article d'une ligne : une ligne en cartons en rend plusieurs. */
export interface OrderRow {
  readonly line: FolieShopPurchaseOrderLineView;
  readonly item: FolieShopPurchaseOrderItemView;
  /** Le premier de sa ligne : c'est lui qui porte le geste sur la ligne. */
  readonly first: boolean;
}

/**
 * **Les lignes d'une commande** (`plan-stock.md`, § 4.3) : commandé, mis
 * en conteneur, reçu. Au brouillon on ajoute et on retire ; une fois passée, une
 * quantité ne fait que baisser.
 */
@Component({
  selector: 'app-order-lines-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    AddOrderLine,
  ],
  templateUrl: './order-lines-card.html',
  styleUrl: './order-lines-card.scss',
})
export class OrderLinesCard {
  private readonly api = inject(PurchaseOrdersService);
  private readonly panels = inject(FoldPanelHostService);
  protected readonly gestures = new PageGestures();

  readonly order = input.required<FolieShopPurchaseOrderView>();
  readonly canWrite = input(false);
  /** La commande est à relire. */
  readonly changed = output();

  protected readonly rowKey = (row: OrderRow): string => row.item.id;
  protected readonly rows = computed<readonly OrderRow[]>(() =>
    this.order().lines.flatMap((line) =>
      line.items.map((item, index) => ({ line, item, first: index === 0 })),
    ),
  );
  protected readonly total = computed(() => piecesLabel(this.order().pieces));
  protected readonly drafting = computed(() => this.canWrite() && this.order().status === 'draft');

  protected readonly columns = computed<readonly FoldTableColumn<OrderRow>[]>(() => {
    const { status } = this.order();
    const columns: FoldTableColumn<OrderRow>[] = [
      { key: 'sku', label: 'Référence', value: (row) => row.item.sku },
      { key: 'name', label: 'Article', value: (row) => articleName(row.item.article) },
      { key: 'line', label: 'Ligne', value: lineLabel },
      { key: 'ordered', label: 'Commandé', numeric: true, value: (row) => row.item.pieces },
    ];
    if (status === 'draft') {
      columns.push({ key: 'priced', label: 'Prix' });
    } else {
      columns.push(
        { key: 'shipped', label: 'Expédié', numeric: true, value: (row) => row.item.shipped },
        { key: 'received', label: 'Reçu', numeric: true, value: (row) => row.item.received },
      );
    }
    if (this.canWrite() && (status === 'draft' || status === 'placed')) {
      columns.push({ key: 'actions', label: 'Actions' });
    }
    return columns;
  });

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected rowOf(row: OrderRow): OrderRow {
    return row;
  }

  async remove({ line }: OrderRow): Promise<void> {
    const done = await this.gestures.run(
      'Ligne retirée.',
      'La ligne n’a pas pu être retirée.',
      () => this.api.removeLine(this.order().id, line.id),
    );
    if (done) {
      this.changed.emit();
    }
  }

  protected async reduce({ line, item }: OrderRow): Promise<void> {
    const { id: orderId, reference: orderReference } = this.order();
    const reduced = await this.panels.open<ReduceLinePanelData, true>(ReduceLinePanel, {
      data: { orderId, orderReference, lineId: line.id, item },
    }).closed;
    if (reduced === true) {
      this.changed.emit();
    }
  }
}

function lineLabel({ line }: OrderRow): string {
  const { position, packCount } = line;
  return packCount === null
    ? `${String(position)}, à la pièce`
    : `${String(position)}, ${String(packCount)} ${packCount > 1 ? 'cartons' : 'carton'}`;
}
