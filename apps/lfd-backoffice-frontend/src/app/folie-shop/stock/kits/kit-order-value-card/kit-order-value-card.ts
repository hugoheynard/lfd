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
import type { FolieShopKitOrderValueView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { articleName } from '../../data/article-name';
import { eurosLabel } from '../../data/stock-euros';
import { KitValuesService } from '../data/kit-values.service';
import { kitsLabel } from '../data/kit-words';

type Line = FolieShopKitOrderValueView['lines'][number];

/**
 * **Ce que valent des kits assemblés** (`plan-stock.md`, § 7.5) : exactement ce
 * que valaient leurs composants. La page ne la monte que sous
 * `folie_shop_stock_value` : sans ce droit, aucun appel. **1 appel**.
 */
@Component({
  selector: 'app-kit-order-value-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './kit-order-value-card.html',
  styleUrl: './kit-order-value-card.scss',
})
export class KitOrderValueCard {
  private readonly api = inject(KitValuesService);
  readonly orderId = input.required<string>();

  protected readonly value = signal<FolieShopKitOrderValueView | null>(null);
  protected readonly failure = signal<string | null>(null);
  protected readonly total = computed(() => {
    const value = this.value();
    return value === null
      ? null
      : { amount: eurosLabel(value.valueMillicents), kits: kitsLabel(value.quantity) };
  });
  protected readonly columns: readonly FoldTableColumn<Line>[] = [
    { key: 'sku', label: 'Référence', value: (line) => line.sku },
    { key: 'name', label: 'Article', value: (line) => articleName(line.article) },
    { key: 'quantity', label: 'Pièces', numeric: true, value: (line) => line.quantity },
    {
      key: 'value',
      label: 'Valeur',
      numeric: true,
      value: (line) => eurosLabel(line.valueMillicents),
    },
  ];
  protected readonly rowKey = (line: Line): string => line.sku;
  /** Le numéro de la dernière lecture : une réponse en retard ne remplace pas la bonne. */
  private reading = 0;

  constructor() {
    effect(() => {
      this.orderId();
      untracked(() => void this.load());
    });
  }

  async load(): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    this.value.set(null);
    this.failure.set(null);
    try {
      const value = await this.api.one(this.orderId());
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
