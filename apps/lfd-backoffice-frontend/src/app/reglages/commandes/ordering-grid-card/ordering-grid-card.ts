import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import {
  ORDERING_GRID_COLUMNS,
  ORDERING_GRID_ROWS,
  type OrderingGrid,
  type OrderingGridCell,
  type OrderingGridClient,
  type OrderingGridColumn,
  type OrderingGridRow,
} from '@lfd/contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  type FoldTableColumn,
} from 'fold-ng';

import {
  cellSentence,
  COLUMN_LABELS,
  ROW_LABELS,
  settingMarks,
  STATE_BADGES,
} from '../ordering-grid-words';

/** Une ligne du tableau : une forme, et ses cinq cases. */
interface GridRow {
  readonly key: OrderingGridRow;
  readonly label: string;
  readonly cells: Readonly<Record<OrderingGridColumn, OrderingGridCell>>;
}

/** La case regardée. */
interface Spot {
  readonly row: OrderingGridRow;
  readonly column: OrderingGridColumn;
}

/** Ce qu'une case montre : son badge (`null` pour « — ») et ses numéros. */
interface CellView {
  readonly badge: (typeof STATE_BADGES)[keyof typeof STATE_BADGES] | null;
  readonly marks: string;
}

/**
 * **La grille « Qui commande »** — cinq saisies en colonnes, cinq formes en
 * lignes (`documentation/commandes/passation/plan-qui-commande-et-comment.md`,
 * § 3.3). Elle ne calcule rien : la page lui passe la grille d'`orderingGridOf`,
 * et elle la met en mots. Chaque case dit son état et les numéros des
 * réglages qui en décident ; un clic dit pourquoi, en une phrase.
 */
@Component({
  selector: 'app-ordering-grid-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    NgTemplateOutlet,
  ],
  templateUrl: './ordering-grid-card.html',
  styleUrl: './ordering-grid-card.scss',
})
export class OrderingGridCard {
  readonly grid = input.required<OrderingGrid>();
  /** Ce que la grille regarde : « Tous les points » ou un point, et le client s'il y en a un. */
  readonly scope = input.required<string>();
  /** Le client regardé (« Voir pour un client ») ; `null` : la grille de principe. */
  readonly client = input<OrderingGridClient | null>(null);

  protected readonly columns: readonly FoldTableColumn<GridRow>[] = [
    { key: 'form', label: 'Forme' },
    ...ORDERING_GRID_COLUMNS.map((column) => ({ key: column, label: COLUMN_LABELS[column] })),
  ];
  protected readonly gridColumns = ORDERING_GRID_COLUMNS;

  protected readonly rows = computed<readonly GridRow[]>(() => {
    const grid = this.grid();
    return ORDERING_GRID_ROWS.map((key) => ({ key, label: ROW_LABELS[key], cells: grid[key] }));
  });

  protected readonly rowKey = (row: GridRow): string => row.key;

  /** La case regardée : la première, tant qu'aucune n'est choisie. */
  protected readonly spot = signal<Spot>({ row: 'scheduled_pickup', column: 'particular_online' });

  /**
   * La case regardée, ou — quand elle ne concerne pas le client regardé — la
   * première qui le concerne.
   */
  private readonly shown = computed<Spot>(() => {
    const spot = this.spot();
    const grid = this.grid();
    if (grid[spot.row][spot.column].state !== 'none') {
      return spot;
    }
    for (const row of ORDERING_GRID_ROWS) {
      const column = ORDERING_GRID_COLUMNS.find((key) => grid[row][key].state !== 'none');
      if (column !== undefined) {
        return { row, column };
      }
    }
    return spot;
  });

  /** Pourquoi la case regardée est ce qu'elle est. */
  protected readonly why = computed(() => {
    const { row, column } = this.shown();
    return {
      where: `${ROW_LABELS[row]} — ${COLUMN_LABELS[column]}`,
      sentence: cellSentence(this.grid()[row][column], column, this.client()),
    };
  });

  protected view(cell: OrderingGridCell): CellView {
    return {
      badge: cell.state === 'none' ? null : STATE_BADGES[cell.state],
      marks: settingMarks(cell).join(' '),
    };
  }

  protected isSpot(row: OrderingGridRow, column: OrderingGridColumn): boolean {
    const spot = this.shown();
    return spot.row === row && spot.column === column;
  }

  protected pick(row: OrderingGridRow, column: OrderingGridColumn): void {
    this.spot.set({ row, column });
  }
}
