import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { AdminOrderBillable, CustomerOrderView } from '@lfd/contracts';
import { FoldBadgeComponent } from 'fold-ng';

import {
  formatCents,
  formatOrderDate,
  isPricedOrder,
  orderStatusLabel,
  orderStatusVariant,
  settlementStatusLabel,
  settlementStatusVariant,
} from '../order-format';
import { orderHeadAmounts } from '../order-corrections';

/**
 * **L'en-tête d'une commande** — la référence, les dates, le statut, le
 * règlement et le montant.
 *
 * Un composant à part pour qu'il se rende à deux endroits sans que son calcul
 * soit recopié : dans le détail (`lfd-order-detail`, la boutique), et dans la
 * bande de tête du back-office, qui tait celui du détail.
 */
@Component({
  selector: 'lfd-order-detail-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldBadgeComponent],
  templateUrl: './order-detail-head.html',
  styleUrl: './order-detail-head.scss',
})
export class OrderDetailHead {
  readonly order = input.required<CustomerOrderView>();

  /**
   * **Le facturable**, côté équipe : le montant devient le facturé quand il
   * diffère du commandé, dit en dessous. `null` par défaut — la boutique lit
   * toujours le montant de sa commande.
   */
  readonly billable = input<AdminOrderBillable | null>(null);

  /** Ce que l'équipe lit à la place du statut (« Repris sur ORD-544 ») ; `null` par défaut. */
  readonly statusText = input<string | null>(null);

  protected readonly statusLabel = computed(
    () => this.statusText() ?? orderStatusLabel(this.order()),
  );
  protected readonly statusVariant = computed(() => orderStatusVariant(this.order().status));
  protected readonly paymentLabel = computed(() => settlementStatusLabel(this.order()));
  protected readonly paymentVariant = computed(() => settlementStatusVariant(this.order()));

  /** Le montant de l'en-tête, et le commandé s'il en diffère — cf. `orderHeadAmounts`. */
  protected readonly amounts = computed(() => orderHeadAmounts(this.order(), this.billable()));
  /** Une commande interne ne montre pas de montant : le badge du règlement le dit. */
  protected readonly priced = computed(() => isPricedOrder(this.order()));

  protected fmtCents(cents: number): string {
    return formatCents(cents);
  }

  protected fmtDate(iso: string): string {
    return formatOrderDate(iso);
  }
}
