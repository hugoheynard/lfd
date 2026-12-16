import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { FolieShopTransferLineView, FolieShopTransferView } from '@lfd/backoffice-contracts';
import {
  FoldCardComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { piecesLabel } from '../../../purchasing/data/order-words';
import { articleName } from '../../data/article-name';
import { LOSS_REASON_LABELS } from '../data/transfer-words';

const COLUMNS: readonly FoldTableColumn<FolieShopTransferLineView>[] = [
  { key: 'sku', label: 'Référence', value: (line) => line.sku },
  { key: 'name', label: 'Article', value: (line) => articleName(line.article) },
  { key: 'quantity', label: 'Expédié', numeric: true, value: (line) => line.quantity },
  { key: 'received', label: 'Entré au stock', numeric: true, value: (line) => line.received ?? 0 },
  { key: 'lost', label: 'Perdu', numeric: true, value: (line) => line.lost ?? 0 },
  {
    key: 'reason',
    label: 'Motif',
    value: ({ lossReason }) => (lossReason === null ? '—' : LOSS_REASON_LABELS[lossReason]),
  },
];

/** **Ce qu'un transfert réceptionné a donné** (`plan-stock.md`, § 5.7) : entré, perdu, et pourquoi. */
@Component({
  selector: 'app-transfer-outcome-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldCardComponent, FoldDataTableComponent, FoldElementTitleComponent],
  templateUrl: './transfer-outcome-card.html',
  styleUrl: './transfer-outcome-card.scss',
})
export class TransferOutcomeCard {
  readonly transfer = input.required<FolieShopTransferView>();

  protected readonly columns = COLUMNS;
  protected readonly rowKey = (line: FolieShopTransferLineView): string => line.sku;
  protected readonly subtitle = computed(() => {
    const { lines } = this.transfer();
    const received = lines.reduce((sum, line) => sum + (line.received ?? 0), 0);
    const lost = lines.reduce((sum, line) => sum + (line.lost ?? 0), 0);
    const losses = lost === 0 ? 'aucune perte' : `${piecesLabel(lost)} en moins`;
    return `${piecesLabel(received)} au stock, ${losses}. Une erreur se corrige par un inventaire.`;
  });
}
