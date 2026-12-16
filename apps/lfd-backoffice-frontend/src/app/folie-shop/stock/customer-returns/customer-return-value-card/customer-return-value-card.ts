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
  FolieShopCustomerReturnValueView,
  FolieShopCustomerReturnView,
} from '@lfd/backoffice-contracts';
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
import { CustomerReturnValuesService } from '../data/customer-return-values.service';
import { VERDICT_LABELS } from '../data/return-verdicts';

type Line = FolieShopCustomerReturnValueView['lines'][number];

/**
 * **Ce que valent des pièces rendues** (`plan-stock.md`, § 7.3) : ce qu'elles
 * valaient en partant. La page ne la monte que sous `folie_shop_stock_value` :
 * sans ce droit, aucun appel. **1 appel**.
 */
@Component({
  selector: 'app-customer-return-value-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './customer-return-value-card.html',
  styleUrl: './customer-return-value-card.scss',
})
export class CustomerReturnValueCard {
  private readonly api = inject(CustomerReturnValuesService);
  readonly customerReturn = input.required<FolieShopCustomerReturnView>();

  protected readonly value = signal<FolieShopCustomerReturnValueView | null>(null);
  protected readonly failure = signal<string | null>(null);
  protected readonly total = computed(() => eurosLabel(this.value()?.valueMillicents ?? '0'));
  /** La valeur ne nomme ni l'article ni le verdict : le retour les porte. */
  protected readonly columns = computed<readonly FoldTableColumn<Line>[]>(() => {
    const { lines } = this.customerReturn();
    const judged = ({ sku, locationId }: Line) =>
      lines.find((line) => line.sku === sku && line.locationId === locationId);
    return [
      { key: 'sku', label: 'Référence', value: (line) => line.sku },
      { key: 'name', label: 'Article', value: (line) => articleName(judged(line)?.article) },
      {
        key: 'verdict',
        label: 'Contrôle',
        value: (line) => {
          const verdict = judged(line)?.verdict;
          return verdict === undefined ? '—' : VERDICT_LABELS[verdict];
        },
      },
      { key: 'quantity', label: 'Pièces', numeric: true, value: (line) => line.quantity },
      {
        key: 'value',
        label: 'Valeur',
        numeric: true,
        value: (line) => eurosLabel(line.valueMillicents),
      },
    ];
  });
  protected readonly rowKey = ({ sku, locationId }: Line): string => `${sku}/${locationId}`;
  /** Le numéro de la dernière lecture : une réponse en retard ne remplace pas la bonne. */
  private reading = 0;

  constructor() {
    effect(() => {
      this.customerReturn();
      untracked(() => void this.load());
    });
  }

  async load(): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    this.value.set(null);
    this.failure.set(null);
    try {
      const value = await this.api.one(this.customerReturn().id);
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
