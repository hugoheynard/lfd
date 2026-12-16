import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FolieShopUndeterminedProductView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { knownName, planGapLabel } from '../data/planning-words';

type Product = FolieShopUndeterminedProductView;

const COLUMNS: readonly FoldTableColumn<Product>[] = [
  { key: 'name', label: 'Produit', value: (row) => knownName(row.productName) },
  { key: 'missing', label: 'Ce qui manque', value: (row) => planGapLabel(row.missing) },
];

/**
 * **Les produits d'une saison dont le plan ne se répartit pas**
 * (`plan-stock.md`, § 10.3 bis) : on ne peut rien proposer pour eux tant que le
 * manque n'est pas comblé, sur la saison ou aux réglages. Aucun appel.
 */
@Component({
  selector: 'app-undetermined-products-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    RouterLink,
  ],
  templateUrl: './undetermined-products-card.html',
  styleUrl: './undetermined-products-card.scss',
})
export class UndeterminedProductsCard {
  readonly seasonId = input.required<string>();
  readonly products = input.required<readonly Product[]>();

  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: Product): string => row.productId;
}
