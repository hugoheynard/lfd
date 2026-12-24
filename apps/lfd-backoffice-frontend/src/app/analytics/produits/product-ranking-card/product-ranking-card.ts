import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import type { ProductSalesRow, ProductSalesView } from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import {
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldSearchComponent,
  FoldSelectComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { searchKey } from '../../../shared/search/search-key';
import { familyKeyOf } from '../../chiffre-d-affaires/panier/basket-format';
import { deltaOf, type Delta } from '../../chiffre-d-affaires/revenue-format';
import { quantityLabel, shareLabel } from '../product-sales-format';

interface ProductRow {
  readonly sku: string;
  readonly name: string;
  readonly family: string;
  readonly clients: string;
  readonly orders: string;
  readonly quantity: string;
  readonly revenue: string;
  readonly share: string;
  readonly delta: Delta;
}

const ALL_FAMILIES = 'all';

/**
 * **Le classement, avec sa recherche et sa famille.** La part se lit toujours
 * sur le total de la période, jamais sur ce que le filtre laisse.
 */
@Component({
  selector: 'app-product-ranking-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldSearchComponent,
    FoldSelectComponent,
  ],
  templateUrl: './product-ranking-card.html',
  styleUrl: './product-ranking-card.scss',
})
export class ProductRankingCard {
  readonly view = input.required<ProductSalesView>();
  readonly picked = output<string>();

  protected readonly all = ALL_FAMILIES;
  protected readonly query = signal('');
  protected readonly family = signal(ALL_FAMILIES);

  protected readonly families = computed(() =>
    this.view().families.map(({ familyId, name }) => ({ key: familyKeyOf(familyId), name })),
  );
  protected readonly filtered = computed(
    () => this.query().trim() !== '' || this.family() !== ALL_FAMILIES,
  );
  protected readonly rows = computed<readonly ProductRow[]>(() => {
    const words = searchKey(this.query()).split(' ');
    const family = this.family();
    const total = this.view().current.linesHtCents;
    return this.view()
      .products.filter((row) => family === ALL_FAMILIES || familyKeyOf(row.familyId) === family)
      .filter((row) => {
        const text = searchKey(`${row.name} ${row.sku}`);
        return words.every((word) => text.includes(word));
      })
      .map((row) => rowOf(row, total));
  });

  protected readonly columns: readonly FoldTableColumn<ProductRow>[] = [
    { key: 'name', label: 'Produit' },
    { key: 'clients', label: 'Clients', numeric: true },
    { key: 'orders', label: 'Commandes', numeric: true },
    { key: 'quantity', label: 'Quantité' },
    { key: 'revenue', label: 'HT et part', numeric: true },
    { key: 'delta', label: 'Évolution', numeric: true },
  ];
  protected readonly rowKey = (row: ProductRow): string => row.sku;
  protected readonly empty = computed(() =>
    this.filtered()
      ? { title: 'Aucun produit ne correspond.' }
      : {
          title: 'Aucun produit vendu sur la période.',
          subtitle: 'Ni sur la période précédente.',
        },
  );
}

function rowOf(product: ProductSalesRow, totalHtCents: number): ProductRow {
  return {
    sku: product.sku,
    name: product.name,
    family: product.familyName,
    clients: String(product.clients),
    orders: String(product.orders),
    quantity: quantityLabel(product.pieces, product.weightGrams),
    revenue: formatCents(product.revenueHtCents),
    share: shareLabel(product.revenueHtCents, totalHtCents),
    delta: deltaOf(product.revenueHtCents, product.previous.revenueHtCents),
  };
}
