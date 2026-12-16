import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type { FolieShopSeasonProductView, FolieShopSeasonView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInlineConfirmComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { PageGestures } from '../../data/gestures';
import { knownName } from '../data/planning-words';
import { SeasonsService } from '../data/seasons.service';
import {
  SeasonProductPanel,
  type SeasonProductPanelData,
} from '../season-product-panel/season-product-panel';

type Row = FolieShopSeasonProductView;

function referencesLabel({ referenceProductIds }: Row): string {
  const count = referenceProductIds.length;
  if (count === 0) {
    return '—';
  }
  return `${String(count)} ${count > 1 ? 'produits' : 'produit'}`;
}

const COLUMNS: readonly FoldTableColumn<Row>[] = [
  { key: 'name', label: 'Produit', value: (row) => knownName(row.productName) },
  { key: 'kind', label: 'Permanent', value: (row) => (row.carryOver ? 'Oui' : 'Non') },
  {
    key: 'target',
    label: 'Quantité visée',
    numeric: true,
    value: (row) => row.targetPieces ?? 'Pas encore',
  },
  { key: 'references', label: 'Produits de référence', value: referencesLabel },
];

/**
 * **L'assortiment d'une saison** (`plan-stock.md`, § 10.3 bis) : ses produits,
 * ce qu'on veut en vendre, et à quoi ils ressemblent. **Aucun appel** à
 * l'ouverture : la page a lu la saison.
 */
@Component({
  selector: 'app-season-products-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInlineConfirmComponent,
  ],
  templateUrl: './season-products-card.html',
  styleUrl: './season-products-card.scss',
})
export class SeasonProductsCard {
  private readonly api = inject(SeasonsService);
  private readonly panels = inject(FoldPanelHostService);
  protected readonly gestures = new PageGestures();

  readonly season = input.required<FolieShopSeasonView>();
  readonly editable = input(false);
  /** La saison est à relire. */
  readonly changed = output();

  protected readonly rowKey = (row: Row): string => row.productId;
  protected readonly nameOf = (row: Row): string => knownName(row.productName);
  protected readonly columns = computed<readonly FoldTableColumn<Row>[]>(() =>
    this.editable() ? [...COLUMNS, { key: 'actions', label: 'Actions' }] : COLUMNS,
  );

  /** @param product la ligne à corriger ; `null` : en ajouter une. */
  async edit(product: Row | null): Promise<void> {
    const done = await this.panels.open<SeasonProductPanelData, true>(SeasonProductPanel, {
      data: { season: this.season(), product },
    }).closed;
    if (done === true) {
      this.changed.emit();
    }
  }

  async remove(product: Row): Promise<void> {
    const done = await this.gestures.run(
      'Produit retiré de la saison.',
      'Le produit n’a pas pu être retiré.',
      () => this.api.removeProduct(this.season().id, product.productId),
    );
    if (done) {
      this.changed.emit();
    }
  }
}
