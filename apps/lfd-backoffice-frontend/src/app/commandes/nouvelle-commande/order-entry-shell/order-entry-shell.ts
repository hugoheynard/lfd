import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import type { TotalRow } from '@lfd/b2b-ui/order';
import type { CatalogItemView, CustomerSkuStat, PickupAddressView } from '@lfd/contracts';
import type { AdminOrderEstimateView, CustomerShelfPricesView } from '@lfd/backoffice-contracts';
import { FoldButtonComponent, FoldCalloutComponent } from 'fold-ng';

import { BarrePanier } from '../barre-panier/barre-panier';
import { type CartStore, saleLineOf } from '../cart.store';
import type { DraftStore } from '../draft.store';
import type { OrderPlacing } from '../order-placing';
import { SourceProduits, type SourceKind } from '../source-produits/source-produits';
import type { PastOrder, PastOrderRow, ProposedLine } from '../source-produits/proposed-line';

/** Ce que la mise en page lit de l'envoi, quelle que soit la clientèle. */
type PlacingState = Pick<
  OrderPlacing<unknown, unknown>,
  'submitting' | 'error' | 'totalChange' | 'dismissChange'
>;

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
  /** L'envoi : son refus, et l'écart de total à confirmer. */
  readonly placing = input.required<PlacingState>();
  /** Ses commandes passées, celle qu'on relit, et ses habitudes ; vides, les onglets le disent. */
  readonly orders = input<readonly PastOrderRow[]>([]);
  readonly selectedOrderId = input<string | null>(null);
  readonly selectedOrder = input<PastOrder | null>(null);
  readonly habits = input<readonly CustomerSkuStat[]>([]);
  /** Ce qui reste en vitrine, par article ; `null` hors d'une vente sur stock. */
  readonly shelfLeft = input<ReadonlyMap<string, number> | null>(null);
  /** Écran étroit : le panier vit dans un tiroir, que la page ouvre. */
  readonly narrow = input(false);

  readonly placeAtNewTotal = output();
  readonly openCart = output();
  readonly selectOrder = output<string>();

  protected readonly source = signal<SourceKind>('catalogue');

  /** Relire une commande passée ouvre son contenu : c'est « la même que mardi ». */
  protected onSelectOrder(id: string): void {
    this.source.set('commande');
    this.selectOrder.emit(id);
  }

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
