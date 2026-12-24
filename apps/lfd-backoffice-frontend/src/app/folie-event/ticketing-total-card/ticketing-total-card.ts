import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { FolieEventCompanyTotalView, FolieEventCompanyView } from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import {
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
} from 'fold-ng';

import { companyName } from '../data/labels';

/**
 * **Le total de la billetterie**, depuis toujours. Une société, un total : on ne les
 * additionne pas, chacune a ses comptes. Les montants viennent tels quels du serveur.
 */
@Component({
  selector: 'app-fe-ticketing-total-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
  ],
  templateUrl: './ticketing-total-card.html',
  styleUrl: './ticketing-total-card.scss',
})
export class TicketingTotalCard {
  readonly totals = input.required<readonly FolieEventCompanyTotalView[]>();
  readonly companies = input.required<readonly Pick<FolieEventCompanyView, 'id' | 'name'>[]>();

  protected readonly rows = computed(() =>
    this.totals().map((total) => ({
      id: total.legalEntityId,
      company: companyName(this.companies(), total.legalEntityId),
      net: formatCents(total.netCents),
      collected: formatCents(total.collectedCents),
      refunded: formatCents(total.refundedCents),
      toRefund: total.toRefundCents === 0 ? null : formatCents(total.toRefundCents),
      byHand: byHandLabel(total),
    })),
  );
}

function byHandLabel({ refundedByHand }: FolieEventCompanyTotalView): string | null {
  const { purchases, collectedCents } = refundedByHand;
  if (purchases === 0) {
    return null;
  }
  const collected = formatCents(collectedCents);
  const orders =
    purchases > 1
      ? `${purchases} commandes ont été remboursées à la main. Elles avaient encaissé ${collected}.`
      : `1 commande a été remboursée à la main. Elle avait encaissé ${collected}.`;
  return `${orders} Le montant rendu n’est écrit nulle part : il n’est pas retiré du total.`;
}
