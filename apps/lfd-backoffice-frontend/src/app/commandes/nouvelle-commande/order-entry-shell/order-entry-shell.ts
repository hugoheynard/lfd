import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import type { TotalRow } from '@lfd/b2b-ui/order';
import type { CatalogItemView, PickupAddressView } from '@lfd/contracts';
import type { AdminOrderEstimateView, CustomerShelfPricesView } from '@lfd/backoffice-contracts';
import { FoldButtonComponent, FoldCalloutComponent } from 'fold-ng';

import { BarrePanier } from '../barre-panier/barre-panier';
import { type CartStore, saleLineOf } from '../cart.store';
import type { DraftStore } from '../draft.store';
import {
  type ProposedLine,
  SourceProduits,
  type SourceKind,
} from '../source-produits/source-produits';

/**
 * **La saisie d'une commande, telle qu'elle se présente**, pour tout client : ce
 * que la passation a refusé, les articles à gauche, le panier à droite — ou, sur
 * petit écran, derrière la barre du bas.
 *
 * Le panier est projeté : chaque clientèle a le sien, avec son règlement. La page
 * ne le monte qu'en large ({@link narrow}) : deux instances vivantes, ce serait
 * deux paniers à tenir d'accord.
 */
@Component({
  selector: 'app-order-entry-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BarrePanier, FoldButtonComponent, FoldCalloutComponent, SourceProduits],
  templateUrl: './order-entry-shell.html',
  styleUrl: './order-entry-shell.scss',
})
export class OrderEntryShell {
  readonly cart = input.required<CartStore>();
  readonly draft = input.required<DraftStore>();
  /** Ce que ce client peut commander, à ses prix. */
  readonly catalogue = input.required<readonly CatalogItemView[]>();
  readonly shelfPrices = input<CustomerShelfPricesView | null>(null);
  readonly pickups = input.required<readonly PickupAddressView[]>();
  readonly estimate = input<AdminOrderEstimateView | null>(null);
  readonly estimateReady = input(false);
  /** Le récapitulatif du client, que la barre du bas résume. */
  readonly rows = input<readonly TotalRow[] | null | undefined>(undefined);
  readonly submitting = input(false);
  /** Le refus de la passation, et l'écart de total à confirmer. */
  readonly placeError = input<string | null>(null);
  readonly totalChange = input<string | null>(null);
  /** Écran étroit : le panier vit dans un tiroir, que la page ouvre. */
  readonly narrow = input(false);

  readonly placeAtNewTotal = output();
  readonly openCart = output();

  protected readonly source = signal<SourceKind>('catalogue');

  protected onAdd(line: ProposedLine): void {
    this.cart().add(
      {
        sku: line.product.id,
        name: line.product.name,
        unitPriceMillicents: line.unitPriceMillicents,
        ...saleLineOf(line.product),
      },
      line.quantity,
    );
  }

  protected onAddAll(lines: readonly ProposedLine[]): void {
    for (const line of lines) {
      this.onAdd(line);
    }
  }
}
