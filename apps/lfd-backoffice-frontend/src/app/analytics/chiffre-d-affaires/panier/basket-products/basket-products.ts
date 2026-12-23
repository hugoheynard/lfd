import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { BasketProduct } from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import {
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { centsGap, familyKeyOf } from '../basket-format';

interface ProductLine {
  readonly sku: string;
  readonly name: string;
  readonly amount: string;
  readonly previous: string;
  readonly gap: string;
}

/** **Les articles d'une famille** : ce que chacun met dans le panier moyen, et avant. */
@Component({
  selector: 'app-basket-products',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
  ],
  templateUrl: './basket-products.html',
})
export class BasketProducts {
  /** La clé de la famille ouverte (`familyKeyOf`). */
  readonly family = input.required<string>();
  readonly name = input.required<string>();
  readonly products = input.required<readonly BasketProduct[]>();
  /** Les deux périodes comparées, en mots. */
  readonly span = input.required<string>();

  protected readonly rows = computed<readonly ProductLine[]>(() =>
    this.products()
      .filter((product) => familyKeyOf(product.familyId) === this.family())
      .map((product) => ({
        sku: product.sku,
        name: product.name,
        amount: formatCents(product.averageHtCents),
        previous: formatCents(product.previousAverageHtCents),
        gap: centsGap(product.averageHtCents, product.previousAverageHtCents),
      })),
  );

  protected readonly columns: readonly FoldTableColumn<ProductLine>[] = [
    { key: 'name', label: 'Article' },
    { key: 'amount', label: 'Dans le panier moyen', numeric: true },
    { key: 'previous', label: 'Période d’avant', numeric: true },
    { key: 'gap', label: 'Écart', numeric: true },
  ];
  protected readonly rowKey = (row: ProductLine): string => row.sku;
  protected readonly empty = { title: 'Aucune vente de cette catégorie sur la période.' };
}
