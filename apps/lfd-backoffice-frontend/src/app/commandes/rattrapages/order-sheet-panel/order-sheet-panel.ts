import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import type { AdminOrderView } from '@lfd/contracts';
import { FoldPanelBodyComponent, FoldPanelHeaderComponent } from 'fold-ng';

import { OrderViewComponent } from '../../order-view/order-view';

/** Ce que la liste passe au panneau : la commande à ouvrir. */
export interface OrderSheetPanelData {
  readonly orderId: string;
}

/**
 * **La fiche d'une commande, dans un panneau à droite** : ouverte depuis une
 * liste de rattrapages, elle laisse la liste derrière elle, et la fermer y
 * ramène au même endroit (décidé par Hugo le 2026-12-06,
 * `plan-rattrapages-dans-commandes.md`, lot R3).
 *
 * C'est le corps de la route `commandes/:orderId`, avec son en-tête. L'onglet
 * ouvert (Détail, Documents, Historique) est tenu par le panneau
 * (`ORDER_VIEW_TAB_STATE`, fourni à l'ouverture) : l'adresse reste celle de la
 * liste.
 */
@Component({
  selector: 'app-order-sheet-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldPanelBodyComponent, FoldPanelHeaderComponent, OrderViewComponent],
  template: `
    <fold-panel-header [title]="title()" closeLabel="Fermer" />
    <fold-panel-body>
      <app-order-view
        [orderId]="data().orderId"
        (loaded)="onLoaded($event)"
        data-order-sheet-panel
      />
    </fold-panel-body>
  `,
})
export class OrderSheetPanel {
  readonly data = input.required<OrderSheetPanelData>();

  /** « Commande », puis son numéro une fois la fiche lue. */
  protected readonly title = signal('Commande');

  protected onLoaded(order: AdminOrderView): void {
    this.title.set(`Commande ${order.orderNumber}`);
  }
}
