import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { FolieShopReceiptView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  type FoldBadgeVariant,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { piecesLabel } from '../../../purchasing/data/order-words';
import { articleName } from '../../data/article-name';
import { readingsLabel } from '../../scan/data/scan-reading';
import {
  CorrectCountPanel,
  type CorrectCountPanelData,
} from '../correct-count-panel/correct-count-panel';
import { ReceiptDesk } from '../data/receipt-desk';
import {
  gapLabel,
  type ReceiptRow,
  receiptRows,
  receiptTotals,
  unplacedReadings,
} from '../data/receipt-rows';

const COLUMNS: readonly FoldTableColumn<ReceiptRow>[] = [
  { key: 'sku', label: 'Référence', value: (row) => row.sku },
  { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
  { key: 'orders', label: 'Commande', value: (row) => row.orders },
  { key: 'expected', label: 'Annoncé', numeric: true, value: (row) => row.expected },
  { key: 'good', label: 'Bonnes', numeric: true },
  { key: 'damaged', label: 'Abîmées', numeric: true },
  { key: 'gap', label: 'Écart' },
];

/**
 * **Annoncé, compté, écart**, article par article (`plan-stock.md`, § 5.6). Le
 * chiffre est celui du serveur ; « + 2 en attente » est encore sur ce poste,
 * et l'écart ne le compte pas.
 *
 * Corriger à la main attend que la file soit vide : une lecture envoyée après
 * s'ajouterait au total qu'on vient d'écrire.
 */
@Component({
  selector: 'app-receipt-items-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
  ],
  templateUrl: './receipt-items-card.html',
  styleUrl: './receipt-items-card.scss',
})
export class ReceiptItemsCard {
  private readonly panels = inject(FoldPanelHostService);
  protected readonly desk = inject(ReceiptDesk);

  readonly receipt = input.required<FolieShopReceiptView>();
  /** Compter encore : la réception est ouverte, et la personne a le droit. */
  readonly editable = input(false);

  protected readonly rowKey = (row: ReceiptRow): string => row.sku;
  protected readonly columns = computed(() =>
    this.editable() ? [...COLUMNS, { key: 'actions', label: 'Actions' }] : COLUMNS,
  );
  protected readonly rows = computed(() => receiptRows(this.receipt(), this.desk.waiting()));
  protected readonly unplaced = computed(() => {
    const count = unplacedReadings(this.receipt(), this.desk.waiting());
    return count === 0 ? null : readingsLabel(count);
  });
  protected readonly subtitle = computed(() => {
    const { expected, good, damaged } = receiptTotals(this.receipt());
    return `${piecesLabel(good + damaged)} sur ${String(expected)} annoncées`;
  });

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected rowOf(row: ReceiptRow): ReceiptRow {
    return row;
  }

  protected gapOf(row: ReceiptRow): string {
    return gapLabel(row.gap);
  }

  protected toneOf({ gap }: ReceiptRow): FoldBadgeVariant {
    if (gap === 0) {
      return 'success';
    }
    return gap < 0 ? 'neutral' : 'warning';
  }

  async correct(row: ReceiptRow | null): Promise<void> {
    const done = await this.panels.open<CorrectCountPanelData, true>(CorrectCountPanel, {
      data: {
        receiptId: this.receipt().id,
        sku: row?.sku ?? null,
        article: row?.article ?? null,
        good: row?.good ?? 0,
        damaged: row?.damaged ?? 0,
      },
    }).closed;
    if (done === true) {
      await this.desk.refresh();
    }
  }
}
