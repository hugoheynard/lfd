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
  FolieShopItemStockValueView,
  FolieShopLocationValueView,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldLoadingStateComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { piecesLabel } from '../../../purchasing/data/order-words';
import { eurosLabel } from '../../data/stock-euros';
import { StockValueService } from '../data/stock-value.service';

const COLUMNS: readonly FoldTableColumn<FolieShopLocationValueView>[] = [
  { key: 'name', label: 'Emplacement', value: (row) => row.locationName },
  { key: 'pieces', label: 'Pièces', numeric: true, value: (row) => row.pieces },
  { key: 'value', label: 'Valeur', numeric: true, value: (r) => eurosLabel(r.valueMillicents) },
];

/**
 * **Ce que vaut un article** (`plan-stock.md`, § 9.2) : son coût moyen, sa
 * valeur et la part de chaque emplacement. La fiche ne la monte que sous
 * `folie_shop_stock_value` : sans ce droit, aucun appel. **1 appel** par article.
 */
@Component({
  selector: 'app-item-value-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './item-value-card.html',
  styleUrl: './item-value-card.scss',
})
export class ItemValueCard {
  private readonly api = inject(StockValueService);
  readonly sku = input.required<string>();

  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: FolieShopLocationValueView): string => row.locationId;
  protected readonly value = signal<FolieShopItemStockValueView | null>(null);
  protected readonly failure = signal<string | null>(null);
  protected readonly words = computed(() => {
    const value = this.value();
    return value === null
      ? null
      : {
          average: value.averageMillicents === null ? null : eurosLabel(value.averageMillicents),
          averageName: value.pieces === 0 ? 'Dernier coût connu d’une pièce' : 'Coût d’une pièce',
          total: `${eurosLabel(value.valueMillicents)}, pour ${piecesLabel(value.pieces)}`,
          locations: value.locations,
        };
  });
  /** Le numéro de la dernière lecture : une réponse en retard ne remplace pas la bonne. */
  private reading = 0;

  constructor() {
    effect(() => {
      this.sku();
      untracked(() => void this.load());
    });
  }

  async load(): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    this.value.set(null);
    this.failure.set(null);
    try {
      const value = await this.api.item(this.sku());
      if (reading === this.reading) {
        this.value.set(value);
      }
    } catch (error) {
      if (reading === this.reading) {
        this.failure.set(httpErrorMessage(error, 'Le serveur ne répond pas.'));
      }
    }
  }
}
