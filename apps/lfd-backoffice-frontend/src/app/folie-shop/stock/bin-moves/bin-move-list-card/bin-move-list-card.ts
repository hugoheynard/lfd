import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { piecesLabel } from '../../../purchasing/data/order-words';
import { articleName } from '../../data/article-name';
import { type BinMoveLine, moveKey } from '../data/bin-move-lines';

/**
 * **Ce qui va changer d'adresse** (`plan-stock.md`, § 5.2). La liste n'est que
 * sur cet écran jusqu'au geste : la carte le dit. Aucun appel.
 */
@Component({
  selector: 'app-bin-move-list-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
  ],
  templateUrl: './bin-move-list-card.html',
  styleUrl: './bin-move-list-card.scss',
})
export class BinMoveListCard {
  readonly lines = input.required<readonly BinMoveLine[]>();
  readonly busy = input(false);
  /** Un code-barres se cherche encore : sa pièce n'est pas dans la liste. */
  readonly searching = input(false);
  readonly removed = output<BinMoveLine>();
  readonly confirmed = output();

  protected readonly rowKey = moveKey;
  protected readonly columns: readonly FoldTableColumn<BinMoveLine>[] = [
    { key: 'sku', label: 'Référence', value: (line) => line.sku },
    { key: 'name', label: 'Article', value: (line) => articleName(line.article) },
    { key: 'from', label: 'De', value: (line) => line.from.code },
    { key: 'to', label: 'Vers', value: (line) => line.to.code },
    { key: 'quantity', label: 'Pièces', numeric: true, value: (line) => line.quantity },
    { key: 'actions', label: 'Actions' },
  ];
  protected readonly action = computed(
    () => `Ranger ${piecesLabel(this.lines().reduce((sum, { quantity }) => sum + quantity, 0))}`,
  );

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected lineOf(line: BinMoveLine): BinMoveLine {
    return line;
  }
}
