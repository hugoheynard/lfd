import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { FolieShopTransferView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  type FoldBadgeVariant,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { piecesLabel } from '../../../purchasing/data/order-words';
import { articleName } from '../../data/article-name';
import { readingsLabel } from '../../scan/data/scan-reading';
import { TransferDesk } from '../data/transfer-desk';
import {
  progressLabel,
  type ProgressRow,
  progressRows,
  transferTotals,
  unplacedReadings,
} from '../data/transfer-rows';
import {
  TransferCountPanel,
  type TransferCountPanelData,
} from '../transfer-count-panel/transfer-count-panel';

/**
 * **Expédié, arrivé, écart**, article par article (`plan-stock.md`, § 5.7). Le
 * chiffre est celui du serveur ; « + 2 en attente » est encore sur ce poste,
 * et l'écart ne le compte pas.
 */
@Component({
  selector: 'app-transfer-arrival-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
  ],
  templateUrl: './transfer-arrival-card.html',
  styleUrl: './transfer-arrival-card.scss',
})
export class TransferArrivalCard {
  private readonly panels = inject(FoldPanelHostService);
  protected readonly desk = inject(TransferDesk);

  readonly transfer = input.required<FolieShopTransferView>();
  readonly editable = input(false);

  protected readonly rowKey = (row: ProgressRow): string => row.sku;
  protected readonly rows = computed(() =>
    progressRows(this.transfer(), 'arrival', this.desk.waiting()),
  );
  protected readonly columns = computed<readonly FoldTableColumn<ProgressRow>[]>(() => [
    { key: 'sku', label: 'Référence', value: (row) => row.sku },
    { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
    { key: 'quantity', label: 'Expédié', numeric: true, value: (row) => row.quantity },
    { key: 'done', label: 'Arrivé', numeric: true },
    { key: 'gap', label: 'Écart' },
    ...(this.editable() ? [{ key: 'actions', label: 'Actions' }] : []),
  ]);
  protected readonly subtitle = computed(() => {
    const { asked, counted } = transferTotals(this.transfer());
    return `${piecesLabel(counted)} sur ${String(asked)} expédiées`;
  });
  protected readonly unplaced = computed(() => {
    const count = unplacedReadings(this.transfer(), this.desk.waiting());
    return count === 0 ? null : readingsLabel(count);
  });

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected rowOf(row: ProgressRow): ProgressRow {
    return row;
  }

  protected gapOf({ gap }: ProgressRow): string {
    return progressLabel(gap);
  }

  protected toneOf({ gap }: ProgressRow): FoldBadgeVariant {
    if (gap === 0) {
      return 'success';
    }
    return gap < 0 ? 'neutral' : 'warning';
  }

  async correct({ sku, article, done }: ProgressRow): Promise<void> {
    const saved = await this.panels.open<TransferCountPanelData, true>(TransferCountPanel, {
      data: {
        transferId: this.transfer().id,
        phase: 'arrival',
        sku,
        article,
        choices: [],
        bin: null,
        bins: [],
        counted: done,
      },
    }).closed;
    if (saved === true) {
      await this.desk.refresh();
    }
  }
}
