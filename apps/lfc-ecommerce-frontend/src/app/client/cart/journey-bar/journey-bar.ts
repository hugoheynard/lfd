import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FoldPanelHostService } from 'fold-ng';

import { OrderContextStore } from '../../order-context.store';
import { OrderDoors } from '../../shop/order-doors';
import { CartBar } from '../cart-bar/cart-bar';

/**
 * **La barre du panier hors de la boutique** (plan
 * `documentation/commandes/passation/parcours-de-service.md`).
 *
 * Le shell la monte dès qu'un brouillon ou un choix existe, ailleurs que sur
 * la boutique — qui garde la sienne. Elle tranche ce que `CartBar` émet :
 * reprendre le parcours, revenir sur le service retenu, et « Régler », qui
 * ouvre le panier à confirmer sur la page où l'on est (Hugo, 2026-12-25), comme
 * celui de la boutique.
 *
 * En mobile seulement (Hugo, 2026-10-27) : au bureau, la barre ne paraît que
 * pendant un dialogue du parcours, qui monte la sienne (`docked`) ; hors
 * dialogue, la barre « Ma commande » du haut de la boutique dit le choix.
 */
@Component({
  selector: 'app-journey-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CartBar],
  templateUrl: './journey-bar.html',
  styleUrl: './journey-bar.scss',
})
export class JourneyBar {
  private readonly doors = inject(OrderDoors);
  private readonly order = inject(OrderContextStore);
  private readonly panels = inject(FoldPanelHostService);

  protected resume(): void {
    void this.doors.resume();
  }

  /** Le retrait s'il manque, puis le panier. Rien à choisir : le panier dit pourquoi. */
  protected async pay(): Promise<void> {
    const missing = this.order.choice() === null && this.doors.serviceOffered();
    if (missing && !(await this.doors.choose())) {
      return;
    }
    const { CartDialog } = await import('../cart-dialog/cart-dialog');
    CartDialog.open(this.panels);
  }

  /** « Modifier » : le panneau qui demande ce qu'on change, comme partout. */
  protected edit(): void {
    void this.doors.modify();
  }
}
