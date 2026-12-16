import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { piecesLabel } from '../../../purchasing/data/order-words';
import type { SoldRow } from '../data/sales-draft';

/**
 * **Les ventes à enregistrer** (`plan-stock.md`, § 8), face au stock de la
 * boutique : ce qui le dépasse se voit avant d'enregistrer. Aucun appel.
 */
@Component({
  selector: 'app-sales-lines-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
  ],
  templateUrl: './sales-lines-card.html',
  styleUrl: './sales-lines-card.scss',
})
export class SalesLinesCard {
  readonly rows = input.required<readonly SoldRow[]>();
  readonly busy = input(false);
  readonly removed = output<string>();

  protected readonly beyond = computed(() => {
    const pieces = this.rows().reduce((sum, row) => sum + row.beyond, 0);
    return pieces === 0 ? null : piecesLabel(pieces);
  });
  protected readonly columns: readonly FoldTableColumn<SoldRow>[] = [
    { key: 'sku', label: 'Référence', value: (row) => row.sku },
    { key: 'name', label: 'Article', value: (row) => row.name },
    { key: 'quantity', label: 'Vendues', numeric: true, value: (row) => row.quantity },
    { key: 'onHand', label: 'Au stock', numeric: true, value: stockLabel },
    { key: 'beyond', label: 'En écart', numeric: true, value: (row) => row.beyond },
    { key: 'actions', label: 'Actions' },
  ];
  protected readonly rowKey = (row: SoldRow): string => row.sku;

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected rowOf(row: SoldRow): SoldRow {
    return row;
  }
}

/** Un kit virtuel n'a pas de pièces à lui : son nombre se dit calculé. */
function stockLabel({ onHand, computed: calculated }: SoldRow): string | number {
  if (onHand === null) {
    return '—';
  }
  return calculated ? `${String(onHand)}, calculé d’après ses composants` : onHand;
}
