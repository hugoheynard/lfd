import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type {
  FolieEventReportRateRevenue,
  FolieEventReportRevenue,
} from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import {
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { rateLabel } from '../data/ledger-draft';

const rateOf = ({ vatRatePercent }: FolieEventReportRateRevenue): string =>
  vatRatePercent === null ? 'Sans taux' : `${rateLabel(vatRatePercent)} %`;

const COLUMNS: readonly FoldTableColumn<FolieEventReportRateRevenue>[] = [
  { key: 'rate', label: 'Taux de TVA', value: rateOf },
  {
    key: 'collected',
    label: 'Encaissé',
    numeric: true,
    value: (row) => formatCents(row.collectedCents),
  },
  {
    key: 'decided',
    label: 'Remboursement décidé',
    numeric: true,
    value: (row) => formatCents(row.refundDecidedCents),
  },
  { key: 'net', label: 'Net', numeric: true, value: (row) => formatCents(row.netCents) },
];

/**
 * **L'argent du bilan.** Deux nets : au total, moins ce qui est réellement
 * rendu ; par taux, moins ce qu'on a décidé de rendre. Les montants viennent
 * tels quels du serveur : l'écran n'en additionne ni n'en déduit aucun.
 */
@Component({
  selector: 'app-fe-report-money-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
  ],
  templateUrl: './report-money-card.html',
  styleUrl: './report-money-card.scss',
})
export class ReportMoneyCard {
  readonly revenue = input.required<FolieEventReportRevenue>();

  protected readonly columns = COLUMNS;
  protected readonly rowKey = rateOf;
  protected readonly euros = formatCents;

  protected readonly paid = computed(() => {
    const count = this.revenue().paidPurchases;
    return count > 1 ? `${String(count)} commandes payées.` : '1 commande payée.';
  });
  protected readonly byHand = computed(() => {
    const { purchases, collectedCents } = this.revenue().refundedByHand;
    const collected = formatCents(collectedCents);
    return purchases > 1
      ? `${String(purchases)} commandes ont été remboursées à la main. Elles avaient encaissé ${collected}.`
      : `1 commande a été remboursée à la main. Elle avait encaissé ${collected}.`;
  });
}
