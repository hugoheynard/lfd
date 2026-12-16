import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import type {
  FolieShopAllocationDirection,
  FolieShopAllocationProposalLineView,
  FolieShopStockWithBinsView,
  MoveFolieShopAllocationPayload,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldNumberInputComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { piecesLabel } from '../../../purchasing/data/order-words';
import { articleName } from '../../data/article-name';
import { availableLabel, isPieceCount } from '../../data/stock-pieces';
import { type TakeRow, takeRows } from '../data/allocation-rows';

/**
 * **De quelles adresses** (`plan-stock.md`, § 5.1) : la proposition du serveur,
 * que l'équipe garde ou corrige. Toutes les adresses qui tiennent l'article
 * sont là. Aucun appel : la page envoie ce que la carte rend.
 */
@Component({
  selector: 'app-allocation-proposal-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './allocation-proposal-card.html',
  styleUrl: './allocation-proposal-card.scss',
})
export class AllocationProposalCard {
  readonly proposal = input.required<readonly FolieShopAllocationProposalLineView[]>();
  /** Le stock du côté d'où partent les pièces. */
  readonly source = input.required<readonly FolieShopStockWithBinsView[]>();
  readonly direction = input.required<FolieShopAllocationDirection>();
  readonly busy = input(false);
  readonly confirmed = output<MoveFolieShopAllocationPayload['lines']>();

  protected readonly rowKey = (row: TakeRow): string => row.key;
  protected readonly columns: readonly FoldTableColumn<TakeRow>[] = [
    { key: 'sku', label: 'Référence', value: (row) => row.sku },
    { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
    { key: 'bin', label: 'Adresse', value: (row) => row.binCode },
    { key: 'held', label: 'Sur l’étagère', numeric: true, value: (row) => row.held },
    { key: 'take', label: 'À prendre' },
  ];
  protected readonly rows = computed(() => takeRows(this.proposal(), this.source()));
  /** Les quantités par adresse, remplies de la proposition. */
  private readonly taken = linkedSignal<ReadonlyMap<string, number | null>>(
    () => new Map(this.rows().map(({ key, proposed }) => [key, proposed])),
  );
  private readonly invalid = computed(() =>
    [...this.taken().values()].some((v) => !isPieceCount(v)),
  );
  protected readonly lines = computed(() =>
    this.rows().flatMap(({ key, sku, binId }) => {
      const quantity = this.taken().get(key) ?? 0;
      return quantity > 0 ? [{ binId, sku, quantity }] : [];
    }),
  );
  private readonly total = computed(() =>
    this.lines().reduce((sum, { quantity }) => sum + quantity, 0),
  );

  /** Ce qui ne va pas, article par article. Moins que demandé n'est pas un refus : c'est dit. */
  protected readonly notes = computed(() =>
    this.proposal().flatMap(({ sku, quantity, available }) => {
      const taken = this.takenOf(sku);
      if (taken > available) {
        return [`${sku} : ${availableLabel(available)}, et vous en prenez ${String(taken)}.`];
      }
      return taken < quantity
        ? [
            `${sku} : ${piecesLabel(taken)} au lieu de ${String(quantity)} (${availableLabel(available)}).`,
          ]
        : [];
    }),
  );
  readonly canConfirm = computed(
    () =>
      !this.invalid() &&
      this.total() > 0 &&
      !this.busy() &&
      this.proposal().every(({ sku, available }) => this.takenOf(sku) <= available),
  );
  protected readonly action = computed(() =>
    this.direction() === 'allocate'
      ? `Donner ${piecesLabel(this.total())} au web`
      : `Reprendre ${piecesLabel(this.total())} au web`,
  );

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected rowOf(row: TakeRow): TakeRow {
    return row;
  }

  protected takenAt({ key }: TakeRow): number | null {
    return this.taken().get(key) ?? null;
  }

  take({ key }: Pick<TakeRow, 'key'>, quantity: number | null): void {
    this.taken.update((taken) => new Map(taken).set(key, quantity));
  }

  confirm(): void {
    if (this.canConfirm()) {
      this.confirmed.emit(this.lines());
    }
  }

  private takenOf(sku: string): number {
    return this.lines()
      .filter((line) => line.sku === sku)
      .reduce((sum, { quantity }) => sum + quantity, 0);
  }
}
