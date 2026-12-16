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
  FolieShopSupplierReturnLineValueView,
  FolieShopSupplierReturnValueView,
  FolieShopSupplierReturnView,
} from '@lfd/backoffice-contracts';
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

import { articleName } from '../../../stock/data/article-name';
import { eurosLabel } from '../../../stock/data/stock-euros';
import { microsLabel } from '../../data/exchange-rate';
import { minorUnitsLabel } from '../../data/minor-units';
import { returnLineKey } from '../data/return-words';
import { SupplierReturnsService } from '../data/supplier-returns.service';

const COLUMNS: readonly FoldTableColumn<FolieShopSupplierReturnLineValueView>[] = [
  { key: 'sku', label: 'Référence', value: (line) => line.sku },
  { key: 'name', label: 'Article', value: (line) => articleName(line.article) },
  { key: 'pieces', label: 'Pièces', numeric: true, value: (line) => line.pieces },
  {
    key: 'value',
    label: 'Valeur sortie',
    numeric: true,
    value: ({ valueMillicents }) => (valueMillicents === null ? '—' : eurosLabel(valueMillicents)),
  },
];

const EURO = 'EUR';

/**
 * **Ce que vaut un retour** (`plan-stock.md`, § 4.8) : la valeur sortie du
 * stock, l'avoir reçu, et l'écart. La page ne monte cette carte que sous
 * `folie_shop_stock_value:read`, une fois le retour expédié. **1 appel** à
 * l'ouverture, un de plus quand il se solde.
 */
@Component({
  selector: 'app-return-value-card',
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
  templateUrl: './return-value-card.html',
  styleUrl: './return-value-card.scss',
})
export class ReturnValueCard {
  private readonly api = inject(SupplierReturnsService);

  readonly supplierReturn = input.required<FolieShopSupplierReturnView>();

  protected readonly columns = COLUMNS;
  protected readonly rowKey = returnLineKey;
  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly value = signal<FolieShopSupplierReturnValueView | null>(null);
  protected readonly shipped = computed(() => eurosLabel(this.value()?.shippedMillicents ?? '0'));
  protected readonly credit = computed(() => {
    const credit = this.value()?.credit ?? null;
    if (credit === null) {
      return null;
    }
    const { currencyCode, currencyExponent, amountMinor, perEuroMicros, valueMillicents } = credit;
    const euros = eurosLabel(valueMillicents);
    return currencyCode === EURO
      ? euros
      : `${minorUnitsLabel(amountMinor, currencyExponent, currencyCode)}, soit ${euros} (1 € = ${microsLabel(perEuroMicros)} ${currencyCode})`;
  });
  /** Ce que l'opération a coûté ; `null` tant que le fournisseur n'a pas répondu. */
  protected readonly outcome = computed(() => {
    const variance = this.value()?.varianceMillicents ?? null;
    if (variance === null) {
      return null;
    }
    if (variance === '0') {
      return 'Aucune perte : l’avoir couvre la valeur sortie.';
    }
    return variance.startsWith('-')
      ? `${eurosLabel(variance.slice(1))} de plus que la valeur sortie`
      : `${eurosLabel(variance)} de perte`;
  });

  /** Ce qui change la réponse : le retour, et son état. */
  private readonly subject = computed(
    () => `${this.supplierReturn().id}\n${this.supplierReturn().status}`,
  );
  private reading = 0;

  constructor() {
    effect(() => {
      this.subject();
      untracked(() => void this.load());
    });
  }

  async load(): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    try {
      const value = await this.api.valueOf(this.supplierReturn().id);
      if (reading === this.reading) {
        this.value.set(value);
        this.state.set('ready');
      }
    } catch {
      if (reading === this.reading) {
        this.state.set('error');
      }
    }
  }
}
