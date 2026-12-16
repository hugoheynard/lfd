import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import type {
  FolieShopCostVarianceView,
  FolieShopStockSourceView,
} from '@lfd/backoffice-contracts';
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
import { namedSku } from '../../data/article-name';
import { signedEurosLabel } from '../../data/stock-euros';
import type { DayRange } from '../data/days';
import { PagedReading } from '../data/paged-reading';
import { StockValueService } from '../data/stock-value.service';
import { PagedSection } from '../paged-section/paged-section';
import { SourceLink } from '../source-link/source-link';

const COLUMNS: readonly FoldTableColumn<FolieShopCostVarianceView>[] = [
  {
    key: 'item',
    label: 'Article',
    value: ({ sku, article }) =>
      sku === null ? 'Aucun article en particulier' : namedSku(sku, article),
  },
  { key: 'day', label: 'Le', value: (row) => instantDayLabel(row.occurredAt) },
  {
    key: 'amount',
    label: 'Écart',
    numeric: true,
    value: (row) => signedEurosLabel(row.amountMillicents),
  },
  { key: 'source', label: 'Document' },
];

/**
 * **Les écarts de coût** (`plan-stock.md`, § 4.5, § 9.3) : ce que le stock
 * n'a pas pu prendre, à part de sa valeur, avec le document qui l'explique.
 * **1 appel** par période et par page.
 */
@Component({
  selector: 'app-cost-variances-card',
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
  templateUrl: './cost-variances-card.html',
  styleUrl: './cost-variances-card.scss',
})
export class CostVariancesCard {
  private readonly api = inject(StockValueService);
  readonly days = input.required<DayRange>();

  protected readonly reading = new PagedReading((page) => this.api.variances(this.days(), page));
  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: FolieShopCostVarianceView): string => row.id;
  protected readonly items = computed(() => this.reading.value()?.items ?? []);
  protected readonly total = computed(() =>
    signedEurosLabel(this.reading.value()?.totalMillicents ?? '0'),
  );

  constructor() {
    effect(() => {
      this.days();
      untracked(() => void this.reading.restart());
    });
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected sourceOf(row: FolieShopCostVarianceView): FolieShopStockSourceView {
    return row.source;
  }
}
