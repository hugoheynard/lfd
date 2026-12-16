import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { FolieShopArticleLabelView, FolieShopReceiptView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { PageGestures } from '../../../purchasing/data/gestures';
import { articleName } from '../../data/article-name';
import { AttachItemPanel, type AttachItemPanelData } from '../attach-item-panel/attach-item-panel';
import {
  CorrectCountPanel,
  type CorrectCountPanelData,
} from '../correct-count-panel/correct-count-panel';
import { ReceiptDesk } from '../data/receipt-desk';
import { ReceiptsService } from '../data/receipts.service';

/** Un article non annoncé, et ce qu'on a décidé de lui. */
interface UnannouncedRow {
  readonly sku: string;
  readonly good: number;
  readonly damaged: number;
  readonly fate: string;
  readonly decided: boolean;
  readonly offOrder: boolean;
  readonly article: FolieShopArticleLabelView | null;
}

const COLUMNS: readonly FoldTableColumn<UnannouncedRow>[] = [
  { key: 'sku', label: 'Référence', value: (row) => row.sku },
  { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
  { key: 'good', label: 'Bonnes', numeric: true, value: (row) => row.good },
  { key: 'damaged', label: 'Abîmées', numeric: true, value: (row) => row.damaged },
  { key: 'fate', label: 'Décision' },
];

/**
 * **Les pièces que le conteneur n'annonçait pas** (`plan-stock.md`, § 5.6) :
 * chacune se rattache à une commande, ou se déclare hors commande, avant de
 * valider. La décision se change jusque-là.
 */
@Component({
  selector: 'app-receipt-unexpected-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
  ],
  templateUrl: './receipt-unexpected-card.html',
  styleUrl: './receipt-unexpected-card.scss',
})
export class ReceiptUnexpectedCard {
  private readonly api = inject(ReceiptsService);
  private readonly panels = inject(FoldPanelHostService);
  protected readonly desk = inject(ReceiptDesk);
  protected readonly gestures = new PageGestures();

  readonly receipt = input.required<FolieShopReceiptView>();
  readonly editable = input(false);

  protected readonly rowKey = (row: UnannouncedRow): string => row.sku;
  protected readonly columns = computed(() =>
    this.editable() ? [...COLUMNS, { key: 'actions', label: 'Actions' }] : COLUMNS,
  );
  readonly rows = computed<readonly UnannouncedRow[]>(() => [
    ...this.receipt().unexpected.map((item) => ({
      ...item,
      fate: item.offOrder ? 'Hors commande' : 'À décider',
      decided: item.offOrder,
    })),
    ...this.receipt()
      .lines.filter((line) => line.attached)
      .map(({ sku, article, good, damaged, orderReference }) => ({
        sku,
        article,
        good,
        damaged,
        fate: `Commande ${orderReference}`,
        decided: true,
        offOrder: false,
      })),
  ]);

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected rowOf(row: UnannouncedRow): UnannouncedRow {
    return row;
  }

  async attach({ sku, article }: UnannouncedRow): Promise<void> {
    const done = await this.panels.open<AttachItemPanelData, true>(AttachItemPanel, {
      data: { receiptId: this.receipt().id, sku, article },
    }).closed;
    if (done === true) {
      await this.desk.refresh();
    }
  }

  async declareOffOrder({ sku }: UnannouncedRow): Promise<void> {
    const done = await this.gestures.run(
      `${sku} est hors commande.`,
      'La pièce n’a pas pu être déclarée hors commande.',
      () => this.api.declareOffOrder(this.receipt().id, sku),
    );
    if (done) {
      await this.desk.refresh();
    }
  }

  async correct({ sku, article, good, damaged }: UnannouncedRow): Promise<void> {
    const done = await this.panels.open<CorrectCountPanelData, true>(CorrectCountPanel, {
      data: { receiptId: this.receipt().id, sku, article, good, damaged },
    }).closed;
    if (done === true) {
      await this.desk.refresh();
    }
  }
}
