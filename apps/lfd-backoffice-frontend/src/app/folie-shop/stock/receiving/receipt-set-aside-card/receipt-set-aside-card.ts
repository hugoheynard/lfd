import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import type { FolieShopReceiptView, FolieShopSetAsideScanView } from '@lfd/backoffice-contracts';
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
import { ReceiptDesk } from '../data/receipt-desk';
import { ReceiptsService } from '../data/receipts.service';

const OUTCOMES: Readonly<Record<FolieShopSetAsideScanView['outcome'], string>> = {
  unknown_code: 'Aucun article n’a ce code',
  ambiguous_code: 'Ce code désigne plusieurs articles ou cartons',
};

/**
 * **Les lectures mises de côté** (`plan-stock.md`, § 5.6) : une pièce est là,
 * et son code ne dit pas laquelle. On la compte à la main, puis on écarte la
 * lecture. Elle reste écrite au serveur.
 */
@Component({
  selector: 'app-receipt-set-aside-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldInlineConfirmComponent,
  ],
  templateUrl: './receipt-set-aside-card.html',
  styleUrl: './receipt-set-aside-card.scss',
})
export class ReceiptSetAsideCard {
  private readonly api = inject(ReceiptsService);
  private readonly desk = inject(ReceiptDesk);
  protected readonly gestures = new PageGestures();

  readonly receipt = input.required<FolieShopReceiptView>();

  protected readonly rowKey = (row: FolieShopSetAsideScanView): string => row.scanId;
  protected readonly columns: readonly FoldTableColumn<FolieShopSetAsideScanView>[] = [
    { key: 'code', label: 'Code lu', value: (row) => row.code },
    { key: 'outcome', label: 'Pourquoi', value: (row) => OUTCOMES[row.outcome] },
    {
      key: 'condition',
      label: 'État',
      value: (row) => (row.condition === 'damaged' ? 'Abîmée' : 'Bonne'),
    },
    { key: 'actions', label: 'Actions' },
  ];

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected scanOf(row: FolieShopSetAsideScanView): FolieShopSetAsideScanView {
    return row;
  }

  async dismiss({ scanId }: FolieShopSetAsideScanView): Promise<void> {
    const done = await this.gestures.run(
      'Lecture écartée.',
      'La lecture n’a pas pu être écartée.',
      () => this.api.dismissScan(this.receipt().id, scanId),
    );
    if (done) {
      await this.desk.refresh();
    }
  }
}
