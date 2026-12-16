import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type {
  FolieShopStockCountSetAsideView,
  FolieShopStockCountView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldInlineConfirmComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PageGestures } from '../../../purchasing/data/gestures';
import type { BinChoice } from '../../data/stock-places';
import { CountDesk } from '../data/count-desk';
import { StockCountsService } from '../data/stock-counts.service';

/**
 * **Les lectures mises de côté** (`plan-stock.md`, § 5.8) : une pièce est là,
 * et son code ne dit pas laquelle. On la compte à la main, puis on écarte la
 * lecture. Elle reste écrite au serveur.
 */
@Component({
  selector: 'app-count-set-aside-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldInlineConfirmComponent,
  ],
  templateUrl: './count-set-aside-card.html',
  styleUrl: './count-set-aside-card.scss',
})
export class CountSetAsideCard {
  private readonly api = inject(StockCountsService);
  private readonly desk = inject(CountDesk);
  protected readonly gestures = new PageGestures();

  readonly count = input.required<FolieShopStockCountView>();
  readonly bins = input<readonly BinChoice[]>([]);
  readonly editable = input(false);

  protected readonly rowKey = (row: FolieShopStockCountSetAsideView): string => row.entryId;
  protected readonly columns = computed<
    readonly FoldTableColumn<FolieShopStockCountSetAsideView>[]
  >(() => [
    { key: 'code', label: 'Code lu', value: (row) => row.code },
    { key: 'bin', label: 'Adresse', value: (row) => this.binCode(row.binId) },
    ...(this.editable() ? [{ key: 'actions', label: 'Actions' }] : []),
  ]);

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected scanOf(row: FolieShopStockCountSetAsideView): FolieShopStockCountSetAsideView {
    return row;
  }

  async dismiss({ entryId }: FolieShopStockCountSetAsideView): Promise<void> {
    const done = await this.gestures.run(
      'Lecture écartée.',
      'La lecture n’a pas pu être écartée.',
      () => this.api.dismissScan(this.count().id, entryId),
    );
    if (done) {
      await this.desk.refresh();
    }
  }

  /** Les lignes portent le code de leur adresse ; une adresse sans ligne, la liste des adresses. */
  private binCode(binId: string): string {
    return (
      this.bins().find(({ id }) => id === binId)?.code ??
      this.count().lines.find((line) => line.binId === binId)?.binCode ??
      '—'
    );
  }
}
