import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
  output,
  signal,
} from '@angular/core';
import type { FolieShopAllocationDirection } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldChoiceCardComponent,
  FoldChoiceGroupComponent,
  FoldComboboxComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldNumberInputComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { articleName } from '../../data/article-name';
import { isPieceCount, STOCK_PIECES_MAX } from '../../data/stock-pieces';
import { type AskedLine, sideOptions, type TwoSides } from '../data/allocation-rows';

interface AskedRow extends AskedLine {
  readonly warehouse: number;
  readonly web: number;
  readonly article: TwoSides['article'];
}

/**
 * **Ce qu'on donne au web, ou qu'on lui reprend** (`plan-stock.md`, § 5.1) :
 * le sens, puis les articles, avec le disponible des deux côtés. Aucun appel :
 * la page demande la proposition.
 */
@Component({
  selector: 'app-allocation-request-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldChoiceCardComponent,
    FoldChoiceGroupComponent,
    FoldComboboxComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './allocation-request-card.html',
  styleUrl: './allocation-request-card.scss',
})
export class AllocationRequestCard {
  readonly sides = input.required<readonly TwoSides[]>();
  readonly busy = input(false);
  readonly direction = model.required<FolieShopAllocationDirection>();
  readonly lines = model.required<readonly AskedLine[]>();
  readonly asked = output();

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly sku = signal<string | null>(null);
  readonly quantity = signal<number | null>(1);

  protected readonly max = STOCK_PIECES_MAX;
  protected readonly options = computed(() => sideOptions(this.sides()));
  protected readonly rowKey = (row: AskedRow): string => row.sku;
  protected readonly columns: readonly FoldTableColumn<AskedRow>[] = [
    { key: 'sku', label: 'Référence', value: (row) => row.sku },
    { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
    {
      key: 'warehouse',
      label: 'Disponible à l’entrepôt',
      numeric: true,
      value: (r) => r.warehouse,
    },
    { key: 'web', label: 'Disponible au web', numeric: true, value: (row) => row.web },
    { key: 'quantity', label: 'Demandé', numeric: true, value: (row) => row.quantity },
    { key: 'actions', label: 'Actions' },
  ];
  protected readonly rows = computed<readonly AskedRow[]>(() =>
    this.lines().map((line) => {
      const side = this.sides().find(({ sku }) => sku === line.sku);
      return {
        ...line,
        warehouse: side?.warehouse ?? 0,
        web: side?.web ?? 0,
        article: side?.article,
      };
    }),
  );
  readonly canAdd = computed(
    () => this.sku() !== null && isPieceCount(this.quantity()) && this.quantity() !== 0,
  );

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected rowOf(row: AskedRow): AskedRow {
    return row;
  }

  chooseDirection(value: string | null): void {
    this.direction.set(value === 'deallocate' ? 'deallocate' : 'allocate');
  }

  /** Un article déjà demandé prend la nouvelle quantité. */
  add(): void {
    const [sku, quantity] = [this.sku(), this.quantity()];
    if (sku === null || quantity === null || !this.canAdd()) {
      return;
    }
    const known = this.lines().some((line) => line.sku === sku);
    this.lines.update((lines) =>
      known
        ? lines.map((line) => (line.sku === sku ? { sku, quantity } : line))
        : [...lines, { sku, quantity }],
    );
    this.sku.set(null);
    this.quantity.set(1);
  }

  remove(sku: string): void {
    this.lines.update((lines) => lines.filter((line) => line.sku !== sku));
  }
}
