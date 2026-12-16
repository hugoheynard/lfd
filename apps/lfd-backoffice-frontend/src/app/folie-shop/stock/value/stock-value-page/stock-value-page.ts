import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type {
  FolieShopCurrentStockValueView,
  FolieShopHeldItemValueView,
  FolieShopItemAmountView,
  FolieShopLocationValueView,
  FolieShopPastStockValueView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { parisToday } from '../../../../shared/paris-today';
import { piecesLabel } from '../../../purchasing/data/order-words';
import { DayForm } from '../../../purchasing/day-form/day-form';
import { expectedDayLabel } from '../../data/incoming-stock';
import { eurosLabel } from '../../data/stock-euros';
import { LOCATION_KIND_LABELS } from '../../data/stock-places';
import { StockTabs } from '../../stock-tabs/stock-tabs';
import { dayBefore } from '../data/days';
import { PagedReading } from '../data/paged-reading';
import { StockValueService } from '../data/stock-value.service';
import { ARTICLE_COLUMNS } from '../data/value-words';
import { PagedSection } from '../paged-section/paged-section';

type Item = FolieShopItemAmountView & Partial<Pick<FolieShopHeldItemValueView, 'locations'>>;

const LOCATION_COLUMNS: readonly FoldTableColumn<FolieShopLocationValueView>[] = [
  { key: 'name', label: 'Emplacement', value: (row) => row.locationName },
  { key: 'kind', label: 'Sorte', value: (row) => LOCATION_KIND_LABELS[row.locationKind] },
  { key: 'pieces', label: 'Pièces', numeric: true, value: (row) => row.pieces },
  { key: 'value', label: 'Valeur', numeric: true, value: (r) => eurosLabel(r.valueMillicents) },
];

const ITEM_COLUMNS: readonly FoldTableColumn<Item>[] = [
  ...ARTICLE_COLUMNS,
  { key: 'pieces', label: 'Pièces', numeric: true, value: (row) => row.pieces },
  { key: 'value', label: 'Valeur', numeric: true, value: (r) => eurosLabel(r.valueMillicents) },
];

/**
 * **Ce que vaut le stock** (`documentation/folie-shop/plan-stock.md`, § 9.3) :
 * maintenant, par emplacement et par article, ou à la fin d'un jour passé, par
 * article. Le jour est dans l'URL (`?jour=`).
 *
 * À l'ouverture : **1 appel**, 1 de plus par page et par jour choisi. La route
 * demande `folie_shop_stock_value`.
 */
@Component({
  selector: 'app-stock-value-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DayForm,
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldPageLayoutComponent,
    PagedSection,
    RouterLink,
    StockTabs,
  ],
  templateUrl: './stock-value-page.html',
  styleUrl: './stock-value-page.scss',
})
export class StockValuePage {
  private readonly api = inject(StockValueService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);

  /** Le paramètre `?jour=` de l'URL ; absent : maintenant. */
  readonly jour = input<string>();

  protected readonly locationColumns = LOCATION_COLUMNS;
  protected readonly itemColumns = computed<readonly FoldTableColumn<Item>[]>(() =>
    this.locations() === null
      ? ITEM_COLUMNS
      : [...ITEM_COLUMNS, { key: 'where', label: 'Par emplacement', value: whereLabel }],
  );
  protected readonly locationKey = (row: FolieShopLocationValueView): string => row.locationId;
  protected readonly itemKey = (row: Item): string => row.sku;
  protected readonly yesterday = dayBefore(parisToday());

  readonly reading = new PagedReading<FolieShopCurrentStockValueView | FolieShopPastStockValueView>(
    (page) => {
      const day = this.jour();
      return day === undefined ? this.api.current(page) : this.api.past(day, page);
    },
  );
  protected readonly title = computed(() => {
    const value = this.reading.value();
    return value !== null && 'day' in value
      ? `Le ${expectedDayLabel(value.day)} au soir`
      : 'Maintenant';
  });
  protected readonly total = computed(() => {
    const total = this.reading.value()?.total;
    return total === undefined
      ? null
      : { value: eurosLabel(total.valueMillicents), pieces: piecesLabel(total.pieces) };
  });
  /** `null` : un jour passé, que le serveur ne répartit pas. */
  protected readonly locations = computed(() => {
    const value = this.reading.value();
    return value !== null && 'locations' in value ? value.locations : null;
  });
  protected readonly items = computed<readonly Item[]>(() => this.reading.value()?.items ?? []);
  /** La fiche d'un article demande le droit du stock, que celui de la valeur ne donne pas. */
  protected readonly canOpenItem = computed(() => this.permissions.can('folie_shop_stock:read'));

  constructor() {
    effect(() => {
      this.jour();
      untracked(() => void this.reading.restart());
    });
  }

  async show(jour: string | null): Promise<void> {
    await this.router.navigate(['/folie-shop/stock/valeur'], { queryParams: { jour } });
  }

  protected openItem(sku: string): void {
    void this.router.navigate(['/folie-shop/stock/articles', sku]);
  }
}

/** « Entrepôt de Lyon : 12 (120,00 €) ; Site web : 3 (30,00 €) ». */
function whereLabel({ locations = [] }: Item): string {
  return locations
    .map(
      ({ locationName, pieces, valueMillicents }) =>
        `${locationName} : ${String(pieces)} (${eurosLabel(valueMillicents)})`,
    )
    .join(' ; ');
}
