import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { FolieShopPackingListReductionView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldCalloutComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  type FoldTableColumn,
} from 'fold-ng';

const COLUMNS: readonly FoldTableColumn<FolieShopPackingListReductionView>[] = [
  { key: 'sku', label: 'Article', value: (row) => row.sku },
  { key: 'order', label: 'Commande' },
  { key: 'before', label: 'Dans le conteneur', numeric: true, value: (row) => row.before },
  { key: 'after', label: 'Après l’import', numeric: true },
];

/**
 * **Ce que l'import retire au conteneur** (`plan-stock.md`, § 4.4 bis) : les
 * pièces de ce fournisseur que la liste n'annonce pas, ou moins. Celles d'une
 * commande soldée passent en premier : elles ne pourraient pas y être remises.
 */
@Component({
  selector: 'app-packing-reductions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldCalloutComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
  ],
  templateUrl: './packing-reductions.html',
  styleUrl: './packing-reductions.scss',
})
export class PackingReductions {
  readonly reductions = input.required<readonly FolieShopPackingListReductionView[]>();

  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: FolieShopPackingListReductionView): string => row.orderItemId;
  protected readonly rows = computed(() =>
    [...this.reductions()].sort((a, b) => Number(b.orderClosed) - Number(a.orderClosed)),
  );
  protected readonly touchesClosed = computed(() =>
    this.reductions().some(({ orderClosed }) => orderClosed),
  );

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected rowOf(row: FolieShopPackingListReductionView): FolieShopPackingListReductionView {
    return row;
  }
}
