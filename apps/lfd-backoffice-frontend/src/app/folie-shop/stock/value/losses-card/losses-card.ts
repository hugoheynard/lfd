import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import type { FolieShopStockLossView, FolieShopStockSourceView } from '@lfd/backoffice-contracts';
import {
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { instantDayLabel } from '../../../data/day-label';
import { piecesLabel } from '../../../purchasing/data/order-words';
import { eurosLabel } from '../../data/stock-euros';
import type { DayRange } from '../data/days';
import { signedPieces } from '../../../data/signed-label';
import { PagedReading } from '../data/paged-reading';
import { StockValueService } from '../data/stock-value.service';
import { ARTICLE_COLUMNS, LOSS_REASON_LABELS } from '../data/value-words';
import { PagedSection } from '../paged-section/paged-section';
import { SourceLink } from '../source-link/source-link';

const COLUMNS: readonly FoldTableColumn<FolieShopStockLossView>[] = [
  ...ARTICLE_COLUMNS,
  { key: 'day', label: 'Le', value: (row) => instantDayLabel(row.occurredAt) },
  { key: 'location', label: 'Emplacement', value: (row) => row.locationName },
  { key: 'reason', label: 'Pourquoi', value: (row) => LOSS_REASON_LABELS[row.reason] },
  { key: 'pieces', label: 'Pièces', numeric: true, value: (row) => signedPieces(row.pieces) },
  { key: 'value', label: 'Valeur', numeric: true, value: (r) => eurosLabel(r.valueMillicents) },
  { key: 'source', label: 'Document' },
];

/**
 * **Les pertes une par une**, avec leur document (`plan-stock.md`, § 9.3) :
 * signées comme dans l'enchaînement de la période, pour s'y retrouver.
 * **1 appel** par période et par page.
 */
@Component({
  selector: 'app-losses-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    PagedSection,
    SourceLink,
  ],
  templateUrl: './losses-card.html',
  styleUrl: './losses-card.scss',
})
export class LossesCard {
  private readonly api = inject(StockValueService);
  readonly days = input.required<DayRange>();

  protected readonly reading = new PagedReading((page) => this.api.losses(this.days(), page));
  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: FolieShopStockLossView): string => row.id;
  protected readonly items = computed(() => this.reading.value()?.items ?? []);
  protected readonly total = computed(() => {
    const total = this.reading.value()?.total;
    return total === undefined
      ? null
      : {
          value: eurosLabel(total.valueMillicents),
          pieces: piecesLabel(Math.abs(total.pieces)),
        };
  });

  constructor() {
    effect(() => {
      this.days();
      untracked(() => void this.reading.restart());
    });
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected sourceOf(row: FolieShopStockLossView): FolieShopStockSourceView {
    return row.source;
  }
}
