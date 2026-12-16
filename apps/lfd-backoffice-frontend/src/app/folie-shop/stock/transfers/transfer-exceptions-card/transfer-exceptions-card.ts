import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type {
  FolieShopTransferScanPhase,
  FolieShopTransferSetAsideScanView,
  FolieShopTransferView,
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
import { piecesLabel } from '../../../purchasing/data/order-words';
import { namedSku } from '../../data/article-name';
import { TransferDesk } from '../data/transfer-desk';
import { unexpectedIn } from '../data/transfer-rows';
import { TransfersService } from '../data/transfers.service';

interface ExceptionRow {
  readonly key: string;
  readonly what: string;
  readonly why: string;
  /** La lecture à écarter, ou l'article à remettre à zéro. */
  readonly target: { readonly scanId: string } | { readonly sku: string };
}

/**
 * **Ce qu'un comptage ne sait pas placer** (`plan-stock.md`, § 5.7) : un code
 * que personne ne reconnaît, ou un article que le transfert ne porte pas. Les
 * deux retiennent le geste suivant.
 */
@Component({
  selector: 'app-transfer-exceptions-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldInlineConfirmComponent,
  ],
  templateUrl: './transfer-exceptions-card.html',
  styleUrl: './transfer-exceptions-card.scss',
})
export class TransferExceptionsCard {
  private readonly api = inject(TransfersService);
  protected readonly desk = inject(TransferDesk);
  protected readonly gestures = new PageGestures();

  readonly transfer = input.required<FolieShopTransferView>();
  readonly phase = input.required<FolieShopTransferScanPhase>();

  protected readonly columns: readonly FoldTableColumn<ExceptionRow>[] = [
    { key: 'what', label: 'Code ou article', value: (row) => row.what },
    { key: 'why', label: 'Ce qu’il faut faire', value: (row) => row.why },
    { key: 'actions', label: 'Actions' },
  ];
  protected readonly rowKey = (row: ExceptionRow): string => row.key;
  protected readonly rows = computed<readonly ExceptionRow[]>(() => [
    ...this.transfer()
      .setAside.filter((scan) => scan.phase === this.phase())
      .map(({ scanId, code }: FolieShopTransferSetAsideScanView) => ({
        key: `scan/${scanId}`,
        what: code,
        why: 'Code non reconnu, pas compté. Comptez la pièce à la main, puis écartez la lecture.',
        target: { scanId },
      })),
    ...unexpectedIn(this.transfer(), this.phase()).map(({ sku, article, pieces }) => ({
      key: `sku/${sku}`,
      what: `${namedSku(sku, article)} (${piecesLabel(pieces)})`,
      why:
        this.phase() === 'picking'
          ? 'Pas demandé. Remettez les pièces à leur place, puis mettez à zéro.'
          : 'Pas expédié. Mettez les pièces de côté, puis mettez à zéro.',
      target: { sku },
    })),
  ]);

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected rowOf(row: ExceptionRow): ExceptionRow {
    return row;
  }

  async settle({ target }: ExceptionRow): Promise<void> {
    const done =
      'sku' in target
        ? await this.gestures.run(
            'Compté mis à zéro.',
            'Le compté n’a pas pu être mis à zéro.',
            () => this.clear(target.sku),
          )
        : await this.gestures.run('Lecture écartée.', 'La lecture n’a pas pu être écartée.', () =>
            this.api.dismissScan(this.transfer().id, this.phase(), target.scanId),
          );
    if (done) {
      await this.desk.refresh();
    }
  }

  private async clear(sku: string): Promise<void> {
    const { id } = this.transfer();
    if (this.phase() === 'arrival') {
      await this.api.setCount(id, sku, 0);
      return;
    }
    const stops = this.desk.pickingList()?.stops.filter((stop) => stop.sku === sku) ?? [];
    await this.api.setPicks(
      id,
      stops.map(({ binId }) => ({ binId, sku, quantity: 0 })),
    );
  }
}
