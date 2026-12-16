import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import type { FolieShopItemSoldCostView } from '@lfd/backoffice-contracts';
import {
  FoldCardComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldIconComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { piecesLabel } from '../../../purchasing/data/order-words';
import { eurosLabel } from '../../data/stock-euros';
import type { DayRange } from '../data/days';
import { PagedReading } from '../data/paged-reading';
import { StockValueService } from '../data/stock-value.service';
import { ARTICLE_COLUMNS } from '../data/value-words';
import { PagedSection } from '../paged-section/paged-section';

const CHANNELS = [
  { key: 'online', label: 'En ligne' },
  { key: 'shops', label: 'En boutique' },
  { key: 'total', label: 'En tout' },
] as const;

const COLUMNS: readonly FoldTableColumn<FolieShopItemSoldCostView>[] = [
  ...ARTICLE_COLUMNS,
  { key: 'pieces', label: 'Pièces vendues', numeric: true, value: (row) => row.total.pieces },
  ...CHANNELS.map(({ key, label }) => ({
    key,
    label: `Coût ${label.toLowerCase()}`,
    numeric: true,
    value: (row: FolieShopItemSoldCostView) => eurosLabel(row[key].costMillicents),
  })),
];

/**
 * **Ce que les pièces vendues avaient coûté** (`plan-stock.md`, § 9.3). Pas
 * une marge, et la carte le dit : le stock ne connaît pas les prix de vente.
 * **1 appel** par période et par page.
 */
@Component({
  selector: 'app-sales-costs-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldCardComponent,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldIconComponent,
    PagedSection,
  ],
  templateUrl: './sales-costs-card.html',
  styleUrl: './sales-costs-card.scss',
})
export class SalesCostsCard {
  private readonly api = inject(StockValueService);
  readonly days = input.required<DayRange>();

  protected readonly reading = new PagedReading((page) => this.api.salesCosts(this.days(), page));
  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: FolieShopItemSoldCostView): string => row.sku;
  protected readonly items = computed(() => this.reading.value()?.items ?? []);
  protected readonly totals = computed(() => {
    const value = this.reading.value();
    return value === null
      ? []
      : CHANNELS.map(({ key, label }) => ({
          key,
          label,
          words: `${eurosLabel(value[key].costMillicents)}, pour ${piecesLabel(value[key].pieces)}`,
        }));
  });

  constructor() {
    effect(() => {
      this.days();
      untracked(() => void this.reading.restart());
    });
  }
}
