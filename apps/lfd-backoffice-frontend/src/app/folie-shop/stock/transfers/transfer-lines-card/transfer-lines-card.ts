import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import type {
  FolieShopStockWithBinsView,
  FolieShopTransferLineView,
  FolieShopTransferView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldComboboxComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInlineConfirmComponent,
  FoldNumberInputComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PageGestures } from '../../../purchasing/data/gestures';
import { piecesLabel } from '../../../purchasing/data/order-words';
import { articleName } from '../../data/article-name';
import { StockLevelsService } from '../../data/stock-levels.service';
import { skuOptions, STOCK_PIECES_MAX } from '../../data/stock-pieces';
import { TransferDesk } from '../data/transfer-desk';
import { transferTotals } from '../data/transfer-rows';
import { TransfersService } from '../data/transfers.service';

type Line = FolieShopTransferLineView;

/**
 * **Ce qu'un transfert emporte** (`plan-stock.md`, § 5.7), tant qu'il est en
 * brouillon. Le disponible de l'origine est dit article par article : au-delà,
 * la préparation serait refusée.
 *
 * Un transfert rouvert garde ce qui était déjà pris, mais ces pièces ne sont
 * plus réservées : la carte le dit.
 *
 * **1 appel** à l'ouverture pour qui peut écrire : le stock de l'origine.
 */
@Component({
  selector: 'app-transfer-lines-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldComboboxComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInlineConfirmComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './transfer-lines-card.html',
  styleUrl: './transfer-lines-card.scss',
})
export class TransferLinesCard {
  private readonly api = inject(TransfersService);
  private readonly levels = inject(StockLevelsService);
  private readonly desk = inject(TransferDesk);
  protected readonly gestures = new PageGestures();

  readonly transfer = input.required<FolieShopTransferView>();
  readonly editable = input(false);

  protected readonly stockState = signal<'loading' | 'error' | 'ready'>('loading');
  private readonly stock = signal<readonly FolieShopStockWithBinsView[]>([]);
  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly sku = signal<string | null>(null);
  readonly quantity = signal<number | null>(1);

  protected readonly max = STOCK_PIECES_MAX;
  protected readonly rowKey = (line: Line): string => line.sku;
  protected readonly options = computed(() => skuOptions(this.stock(), this.transfer().lines));
  protected readonly alreadyPicked = computed(() => {
    const { lines, unexpected } = this.transfer();
    const pieces = [...lines, ...unexpected].reduce((sum, { picked }) => sum + picked, 0);
    return pieces === 0 ? null : piecesLabel(pieces);
  });
  protected readonly reopened = computed(
    () => this.transfer().status === 'draft' && this.alreadyPicked() !== null,
  );
  protected readonly subtitle = computed(() => piecesLabel(transferTotals(this.transfer()).asked));
  protected readonly columns = computed<readonly FoldTableColumn<Line>[]>(() => [
    { key: 'sku', label: 'Référence', value: (line) => line.sku },
    { key: 'name', label: 'Article', value: (line) => articleName(line.article) },
    { key: 'quantity', label: 'À transférer', numeric: true, value: (line) => line.quantity },
    ...(this.editable() && this.stockState() === 'ready'
      ? [{ key: 'available', label: 'Disponible à l’origine' }]
      : []),
    ...(this.alreadyPicked() === null
      ? []
      : [
          {
            key: 'picked',
            label: 'Déjà pris',
            numeric: true,
            value: (line: Line): number => line.picked,
          },
        ]),
    ...(this.editable() ? [{ key: 'actions', label: 'Actions' }] : []),
  ]);
  protected readonly known = computed(() =>
    this.transfer().lines.some((line) => line.sku === this.sku()),
  );
  readonly canSave = computed(() => {
    const quantity = this.quantity();
    return (
      this.sku() !== null &&
      quantity !== null &&
      Number.isInteger(quantity) &&
      quantity >= 1 &&
      quantity <= STOCK_PIECES_MAX &&
      !this.gestures.busy()
    );
  });

  constructor() {
    const originId = computed(() => (this.editable() ? this.transfer().origin.id : null));
    effect(() => {
      const id = originId();
      if (id !== null) {
        untracked(() => void this.loadStock(id));
      }
    });
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected lineOf(line: Line): Line {
    return line;
  }

  protected availableOf({ sku }: Line): number {
    return this.stock().find((row) => row.sku === sku)?.available ?? 0;
  }

  protected reloadStock(): void {
    void this.loadStock(this.transfer().origin.id);
  }

  /** Reprend une ligne dans la saisie. */
  edit({ sku, quantity }: Line): void {
    this.sku.set(sku);
    this.quantity.set(quantity);
  }

  async save(): Promise<void> {
    const [sku, quantity] = [this.sku(), this.quantity()];
    if (sku === null || quantity === null || !this.canSave()) {
      return;
    }
    const done = await this.gestures.run(
      `${sku} : ${piecesLabel(quantity)} à transférer.`,
      'La ligne n’a pas pu être enregistrée.',
      () => this.api.setLine(this.transfer().id, sku, quantity),
    );
    if (done) {
      this.sku.set(null);
      this.quantity.set(1);
      await this.desk.refresh();
    }
  }

  async remove({ sku }: Line): Promise<void> {
    const done = await this.gestures.run(
      'Article retiré du transfert.',
      'L’article n’a pas pu être retiré.',
      () => this.api.removeLine(this.transfer().id, sku),
    );
    if (done) {
      await this.desk.refresh();
    }
  }

  private async loadStock(originId: string): Promise<void> {
    this.stockState.set('loading');
    try {
      this.stock.set(await this.levels.at(originId));
      this.stockState.set('ready');
    } catch {
      this.stockState.set('error');
    }
  }
}
