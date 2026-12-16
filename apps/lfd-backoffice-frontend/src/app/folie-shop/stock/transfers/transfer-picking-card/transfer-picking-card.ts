import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type {
  FolieShopPickingListView,
  FolieShopTransferPickPayload,
  FolieShopTransferView,
} from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInlineConfirmComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { PageGestures } from '../../../purchasing/data/gestures';
import { piecesLabel } from '../../../purchasing/data/order-words';
import { articleName, namedSku } from '../../data/article-name';
import type { BinChoice } from '../../data/stock-places';
import {
  EmptyShelfButton,
  type ExpectedShelf,
} from '../../doubts/empty-shelf-button/empty-shelf-button';
import { readingsLabel } from '../../scan/data/scan-reading';
import { TransferDesk } from '../data/transfer-desk';
import { type StopRow, stopRows, transferTotals, unplacedReadings } from '../data/transfer-rows';
import { TransfersService } from '../data/transfers.service';
import {
  TransferCountPanel,
  type TransferCountPanelData,
} from '../transfer-count-panel/transfer-count-panel';

/**
 * **La liste de prélèvement** (`plan-stock.md`, § 5.7), adresse par adresse
 * dans l'ordre où on les parcourt : ce qui est pris, et ce qui reste à prendre
 * d'après le serveur. Tout se fait aussi à la main, une fois les lectures de ce
 * poste envoyées : une lecture partie après s'ajouterait au total écrit. Une
 * étagère trouvée vide se signale de sa ligne (§ 10.4), sans rien y noter.
 */
@Component({
  selector: 'app-transfer-picking-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    EmptyShelfButton,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInlineConfirmComponent,
  ],
  templateUrl: './transfer-picking-card.html',
  styleUrl: './transfer-picking-card.scss',
})
export class TransferPickingCard {
  private readonly api = inject(TransfersService);
  private readonly panels = inject(FoldPanelHostService);
  protected readonly desk = inject(TransferDesk);
  protected readonly gestures = new PageGestures();

  readonly transfer = input.required<FolieShopTransferView>();
  readonly list = input.required<FolieShopPickingListView>();
  readonly bins = input<readonly BinChoice[]>([]);
  readonly editable = input(false);

  protected readonly rowKey = (row: StopRow): string => row.key;
  protected readonly rows = computed(() => stopRows(this.list(), this.desk.waiting()));
  protected readonly columns = computed<readonly FoldTableColumn<StopRow>[]>(() => [
    { key: 'bin', label: 'Adresse', value: (row) => row.binLabel },
    { key: 'sku', label: 'Référence', value: (row) => row.sku },
    { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
    { key: 'toPick', label: 'À prendre', numeric: true, value: (row) => row.toPick },
    { key: 'picked', label: 'Pris', numeric: true },
    ...(this.editable() ? [{ key: 'actions', label: 'Actions' }] : []),
  ]);
  protected readonly subtitle = computed(() => {
    const { asked, picked } = transferTotals(this.transfer());
    return `${piecesLabel(picked)} sur ${String(asked)}, dans l’ordre des adresses`;
  });
  protected readonly missing = computed(() =>
    this.list()
      .missing.map(
        ({ sku, article, quantity }) => `${namedSku(sku, article)} (${piecesLabel(quantity)})`,
      )
      .join(', '),
  );
  protected readonly unplaced = computed(() => {
    const count = unplacedReadings(this.transfer(), this.desk.waiting());
    return count === 0 ? null : readingsLabel(count);
  });
  protected readonly leftToPick = computed(() =>
    this.list().stops.reduce((sum, stop) => sum + stop.toPick, 0),
  );
  protected readonly takeAllMessage = computed(
    () =>
      `${piecesLabel(this.leftToPick())} seront notées prises aux adresses de la liste, sans scan. Faites-le quand elles sont dans le carton.`,
  );
  protected readonly locked = computed(
    () => this.desk.holdsBack() !== null || this.gestures.busy(),
  );

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected rowOf(row: StopRow): StopRow {
    return row;
  }

  /** `null` : l'étagère n'est pas en entrepôt, ou on n'y attend plus rien. */
  protected emptyShelf({ binId, binLabel, sku, toPick }: StopRow): ExpectedShelf | null {
    const { origin } = this.transfer();
    return origin.kind === 'warehouse' && toPick > 0
      ? { warehouseId: origin.id, binId, binCode: binLabel, sku }
      : null;
  }

  async takeAll(): Promise<void> {
    await this.take(
      this.list()
        .stops.filter((stop) => stop.toPick > 0)
        .map(({ binId, sku, picked, toPick }) => ({ binId, sku, quantity: picked + toPick })),
    );
  }

  async takeStop({ binId, sku, picked, toPick }: StopRow): Promise<void> {
    await this.take([{ binId, sku, quantity: picked + toPick }]);
  }

  async correct(row: StopRow | null): Promise<void> {
    const done = await this.panels.open<TransferCountPanelData, true>(TransferCountPanel, {
      data: {
        transferId: this.transfer().id,
        phase: 'picking',
        sku: row?.sku ?? null,
        article: row?.article ?? null,
        choices: this.transfer().lines,
        bin: row === null ? null : { id: row.binId, code: row.binLabel },
        bins: this.bins(),
        counted: row?.picked ?? 0,
      },
    }).closed;
    if (done === true) {
      await this.desk.refresh();
    }
  }

  private async take(picks: readonly FolieShopTransferPickPayload[]): Promise<void> {
    if (picks.length === 0 || this.locked()) {
      return;
    }
    const done = await this.gestures.run(
      'Prélèvement enregistré.',
      'Le prélèvement n’a pas pu être enregistré.',
      () => this.api.setPicks(this.transfer().id, picks),
    );
    if (done) {
      await this.desk.refresh();
    }
  }
}
