import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import {
  formatCents,
  isPricedOrder,
  orderHeadAmounts,
  orderStatusLabel,
  orderStatusVariant,
  settlementStatusLabel,
  settlementStatusVariant,
} from '@lfd/b2b-ui/order';
import type { AdminOrderView } from '@lfd/contracts';
import { FoldBadgeComponent } from 'fold-ng';

import { movedToNoteLabel, orderHeader } from '../order-header';

/**
 * **La bande de tête d'une commande, vue du staff.** Dans l'ordre où on la
 * lit : qui, où elle en est et combien, puis comment et quel jour elle part.
 * Les dates de passation et le contact se lisent ailleurs sur la page.
 *
 * Propre au back-office : la boutique garde l'en-tête du détail partagé. Les
 * mots du statut, du règlement et du montant viennent des mêmes fonctions de
 * `@lfd/b2b-ui` que lui — rien n'est recopié.
 */
@Component({
  selector: 'app-order-masthead',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldBadgeComponent],
  templateUrl: './order-masthead.html',
  styleUrl: './order-masthead.scss',
})
export class OrderMasthead {
  readonly order = input.required<AdminOrderView>();

  protected readonly header = computed(() => orderHeader(this.order()));

  /**
   * Le facturé dès qu'il diffère du commandé, dit en dessous ; `null` pour une
   * commande interne : aucun montant, le badge du règlement le dit.
   */
  protected readonly total = computed(() => {
    if (!isPricedOrder(this.order())) {
      return null;
    }
    const { total, ordered } = orderHeadAmounts(this.order(), this.order().billable ?? null);
    return {
      value: formatCents(total.cents),
      basis: ordered === null ? total.basis : `${total.basis} facturé`,
      ordered: ordered === null ? null : `Commandé ${formatCents(ordered.cents)} ${ordered.basis}`,
    };
  });

  protected readonly statusLabel = computed(
    () => movedToNoteLabel(this.order()) ?? orderStatusLabel(this.order()),
  );
  protected readonly statusVariant = computed(() => orderStatusVariant(this.order().status));
  protected readonly paymentLabel = computed(() => settlementStatusLabel(this.order()));
  protected readonly paymentVariant = computed(() => settlementStatusVariant(this.order()));
}
