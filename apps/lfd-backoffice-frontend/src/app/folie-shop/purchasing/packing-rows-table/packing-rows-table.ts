import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';
import type { FolieShopPackingListRowView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInputComponent,
  FoldNumberInputComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { EMPTY_ROW_DRAFT, type RowDraft, rowsToReview } from '../data/packing-corrections';
import { piecesLabel } from '../data/order-words';

/** Un fichier peut avoir 5 000 lignes : on en dessine assez pour travailler. */
const VISIBLE_MAX = 200;

const COLUMNS: readonly FoldTableColumn<FolieShopPackingListRowView>[] = [
  { key: 'line', label: 'Ligne', value: (row) => row.line },
  { key: 'file', label: 'Dans le fichier', value: fileLabel },
  { key: 'outcome', label: 'Résultat' },
  { key: 'sku', label: 'Article' },
  { key: 'pieces', label: 'Pièces' },
  { key: 'carton', label: 'Carton' },
  { key: 'discard', label: 'Écarter' },
];

const BADGES = {
  matched: { variant: 'success', label: 'Rattachée' },
  discarded: { variant: 'neutral', label: 'Écartée' },
  problem: { variant: 'warning', label: 'À corriger' },
} as const;

/**
 * **Les lignes de l'aperçu, et leurs corrections** (`plan-stock.md`,
 * § 4.4 bis). Un champ vide garde ce que le fichier dit, montré en filigrane.
 * Corriger n'envoie rien : le résultat change quand l'aperçu est relancé.
 */
@Component({
  selector: 'app-packing-rows-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInputComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './packing-rows-table.html',
  styleUrl: './packing-rows-table.scss',
})
export class PackingRowsTable {
  readonly rows = input.required<readonly FolieShopPackingListRowView[]>();
  readonly drafts = model<ReadonlyMap<number, RowDraft>>(new Map());

  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: FolieShopPackingListRowView): number => row.line;
  readonly showAll = signal(false);
  private readonly listed = computed(() =>
    this.showAll() ? this.rows() : rowsToReview(this.rows(), this.drafts()),
  );
  protected readonly visible = computed(() => this.listed().slice(0, VISIBLE_MAX));
  protected readonly hidden = computed(() => this.listed().length - this.visible().length);

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected rowOf(row: FolieShopPackingListRowView): FolieShopPackingListRowView {
    return row;
  }

  protected draftOf(row: FolieShopPackingListRowView): RowDraft {
    return this.drafts().get(row.line) ?? EMPTY_ROW_DRAFT;
  }

  protected badgeOf(row: FolieShopPackingListRowView): (typeof BADGES)[keyof typeof BADGES] {
    return BADGES[row.outcome];
  }

  /** Le problème dans les mots du serveur, ou les commandes qui reçoivent les pièces. */
  protected detailOf({ message, orders }: FolieShopPackingListRowView): string | null {
    if (message !== null) {
      return message;
    }
    return orders.length === 0
      ? null
      : orders.map(({ reference, pieces }) => `${reference} : ${piecesLabel(pieces)}`).join(', ');
  }

  edit(row: FolieShopPackingListRowView, change: Partial<RowDraft>): void {
    const draft = { ...this.draftOf(row), ...change };
    this.drafts.update((drafts) => new Map(drafts).set(row.line, draft));
  }
}

function fileLabel(row: FolieShopPackingListRowView): string {
  return (
    [row.code, row.supplierReference, row.size, row.colour]
      .filter((cell) => cell !== '')
      .join(' · ') || '—'
  );
}
