import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { CartRow } from '@lfd/b2b-ui/cart';
import { LineOptionsPicker } from '@lfd/b2b-ui/line-options';
import { FoldCalloutComponent } from 'fold-ng';

import type { CartStore, PricedCartLine } from '../cart.store';
import type { ItemLimitNotice } from '../item-limits';

/**
 * **Les lignes du panier**, pour tout client : l'article, sa quantité, ses options
 * quand ce client s'en voit proposer, et ce que dit la limite de son produit. Les
 * prix sont ceux du devis, posés par l'appelant.
 */
@Component({
  selector: 'app-panier-lines',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CartRow, FoldCalloutComponent, LineOptionsPicker],
  templateUrl: './panier-lines.html',
  styleUrl: './panier-lines.scss',
})
export class PanierLines {
  readonly cart = input.required<CartStore>();
  readonly lines = input.required<readonly PricedCartLine[]>();
  /** Le mot de chaque ligne fermée par la limite de son produit, par SKU. */
  readonly notices = input.required<ReadonlyMap<string, ItemLimitNotice>>();
}
