import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { RevenueReportView } from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import {
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { percentOf } from '../revenue-format';

interface ClientRow {
  readonly key: string;
  readonly name: string;
  readonly companyId: string | null;
  readonly orders: string;
  readonly revenue: string;
  readonly percent: string;
  /** La longueur de la barre, en % de celle du premier client. */
  readonly barWidth: number;
}

const FULL_BAR = 100;

/** Le premier client fait la barre pleine : les écarts restent visibles même si chacun pèse peu. */
export function barWidthOf(revenueHtCents: number, topHtCents: number): number {
  return topHtCents <= 0 ? 0 : Math.round((revenueHtCents / topHtCents) * FULL_BAR);
}

/**
 * **Les dix premiers clients** de la période, en barres triées : une longueur se
 * compare mieux qu'un nombre. Une société ouvre sa fiche.
 */
@Component({
  selector: 'app-revenue-clients-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    RouterLink,
  ],
  templateUrl: './revenue-clients-card.html',
  styleUrl: './revenue-clients-card.scss',
})
export class RevenueClientsCard {
  readonly report = input.required<RevenueReportView>();

  protected readonly rows = computed<readonly ClientRow[]>(() => {
    const { topClients, current } = this.report();
    const topHtCents = Math.max(0, ...topClients.map((client) => client.revenueHtCents));
    return topClients.map((client) => ({
      key: client.clientKey,
      name: client.name === '' ? 'Sans nom' : client.name,
      companyId: client.companyId,
      orders: String(client.orders),
      revenue: formatCents(client.revenueHtCents),
      percent: percentOf(client.revenueHtCents, current.revenueHtCents),
      barWidth: barWidthOf(client.revenueHtCents, topHtCents),
    }));
  });

  protected readonly columns: readonly FoldTableColumn<ClientRow>[] = [
    { key: 'name', label: 'Client' },
    { key: 'revenue', label: 'CA HT et part du total' },
    { key: 'orders', label: 'Commandes', numeric: true },
  ];

  protected readonly rowKey = (row: ClientRow): string => row.key;
  protected readonly empty = { title: 'Aucune vente sur la période.' };
}
