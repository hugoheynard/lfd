import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';
import type {
  ChangeFolieShopVariantPricesPayload,
  FolieShopProductView,
  FolieShopVariantView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldInputComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { parcelLabel } from '../data/parcel-label';
import { priceCentsOf, priceLabel } from '../data/price-input';
import { variantLabel, type AxisNames } from '../data/variant-grid';

/**
 * **Les déclinaisons d'un produit** (`plan-catalogue.md`, § 5.4, § 5.10) :
 * leur combinaison, leur SKU (figé à la création), leur prix TTC, leur statut
 * et le colis que l'expédition prendra. Le **prix en lot** pose un prix sur
 * les déclinaisons cochées, en un geste — un fait par déclinaison côté
 * serveur. Un clic sur une ligne ouvre sa saisie. Le prix le plus bas des
 * 30 jours (§ 5.10), que la vue du produit porte par déclinaison, est le prix
 * de référence d'une future annonce de réduction.
 */
@Component({
  selector: 'app-product-variants-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldInputComponent,
  ],
  templateUrl: './product-variants-card.html',
  styleUrl: './product-variants-card.scss',
})
export class ProductVariantsCard {
  readonly product = input.required<FolieShopProductView>();
  readonly names = input.required<AxisNames>();
  readonly editable = input(false);
  readonly busy = input(false);

  readonly changePrices = output<ChangeFolieShopVariantPricesPayload>();
  readonly open = output<string>();

  protected readonly rowKey = (row: FolieShopVariantView): string => row.id;
  protected readonly selectionLabel = (row: FolieShopVariantView): string =>
    variantLabel(row, this.names());

  protected readonly columns = computed<readonly FoldTableColumn<FolieShopVariantView>[]>(() => {
    const names = this.names();
    const defaultId = this.product().defaultVariantId;
    return [
      {
        key: 'label',
        label: 'Déclinaison',
        value: (row) => `${variantLabel(row, names)}${row.id === defaultId ? ' (par défaut)' : ''}`,
      },
      { key: 'sku', label: 'SKU', value: (row) => row.sku },
      {
        key: 'price',
        label: 'Prix TTC',
        numeric: true,
        value: (row) => priceLabel(row.priceCents),
      },
      {
        key: 'lowest',
        label: 'Prix le plus bas sur 30 jours',
        numeric: true,
        value: (row) =>
          row.lowestPriceCents30d === null ? '—' : priceLabel(row.lowestPriceCents30d),
      },
      {
        key: 'status',
        label: 'Statut',
        value: (row) => (row.status === 'active' ? 'Active' : 'Arrêtée'),
      },
      { key: 'parcel', label: 'Colis', value: (row) => parcelLabel(row) },
      { key: 'gtin', label: 'GTIN', value: (row) => row.gtin ?? '—' },
    ];
  });

  /** La sélection et le prix du lot — publics pour que la spec joue le geste. */
  readonly selected = signal<ReadonlySet<string | number>>(new Set());
  readonly batchPrice = signal('');
  protected readonly batchCents = computed(() => priceCentsOf(this.batchPrice()));
  protected readonly selectedIds = computed(() => {
    const known = new Set(this.product().variants.map((variant) => variant.id));
    return [...this.selected()].filter(
      (key): key is string => typeof key === 'string' && known.has(key),
    );
  });

  constructor() {
    // Une sélection ne survit pas à une relecture : les déclinaisons ont pu changer.
    effect(() => {
      this.product();
      this.selected.set(new Set());
    });
  }

  submitBatch(): void {
    const priceCents = this.batchCents();
    const variantIds = this.selectedIds();
    if (priceCents === null || variantIds.length === 0) {
      return;
    }
    this.changePrices.emit({ variantIds, priceCents });
    this.batchPrice.set('');
  }
}
