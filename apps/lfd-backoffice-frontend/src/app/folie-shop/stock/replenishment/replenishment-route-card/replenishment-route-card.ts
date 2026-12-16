import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  FolieShopReplenishmentLineView,
  FolieShopReplenishmentRouteView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { piecesLabel } from '../../../purchasing/data/order-words';
import { articleName } from '../../data/article-name';

type Line = FolieShopReplenishmentLineView;

const COLUMNS: readonly FoldTableColumn<Line>[] = [
  { key: 'sku', label: 'Référence', value: (row) => row.sku },
  { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
  { key: 'quantity', label: 'À envoyer', numeric: true, value: (row) => row.quantity },
  { key: 'available', label: 'Disponible là-bas', numeric: true, value: (row) => row.available },
  { key: 'arriving', label: 'À venir', value: arrivingLabel },
  { key: 'minimum', label: 'Minimum', numeric: true, value: (row) => row.minimum },
  { key: 'target', label: 'Cible', numeric: true, value: (row) => row.target },
];

/** « 2 en route, 3 en préparation » ; « 0 » si rien n'arrive. */
function arrivingLabel({ incoming, drafted }: Line): string {
  const parts = [
    ...(incoming > 0 ? [`${String(incoming)} en route`] : []),
    ...(drafted > 0 ? [`${String(drafted)} en préparation`] : []),
  ];
  return parts.length === 0 ? '0' : parts.join(', ');
}

/**
 * **Un trajet proposé** (`plan-stock.md`, § 10.1) : les articles passés sous
 * leur minimum, et pourquoi. Vers une boutique, un brouillon de transfert ;
 * vers l'en-ligne que l'entrepôt héberge, rien ne voyage, et l'écran du web
 * prend la suite. Aucun appel : la page crée le brouillon.
 */
@Component({
  selector: 'app-replenishment-route-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    RouterLink,
  ],
  templateUrl: './replenishment-route-card.html',
  styleUrl: './replenishment-route-card.scss',
})
export class ReplenishmentRouteCard {
  readonly route = input.required<FolieShopReplenishmentRouteView>();
  readonly editable = input(false);
  /** Ce trajet se crée. */
  readonly busy = input(false);
  /** Un geste est en cours, sur ce trajet ou un autre. */
  readonly locked = input(false);
  readonly drafted = output();

  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: Line): string => row.sku;
  protected readonly title = computed(
    () => `${this.route().origin.name} → ${this.route().destination.name}`,
  );
  protected readonly subtitle = computed(() => {
    const pieces = this.route().lines.reduce((sum, { quantity }) => sum + quantity, 0);
    return `${piecesLabel(pieces)} pour remonter vers la cible`;
  });
}
