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
}

/** **Les dix premiers clients** de la période ; une société ouvre sa fiche. */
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
})
export class RevenueClientsCard {
  readonly report = input.required<RevenueReportView>();

  protected readonly rows = computed<readonly ClientRow[]>(() => {
    const { topClients, current } = this.report();
    return topClients.map((client) => ({
      key: client.clientKey,
      name: client.name === '' ? 'Sans nom' : client.name,
      companyId: client.companyId,
      orders: String(client.orders),
      revenue: formatCents(client.revenueHtCents),
      percent: percentOf(client.revenueHtCents, current.revenueHtCents),
    }));
  });

  protected readonly columns: readonly FoldTableColumn<ClientRow>[] = [
    { key: 'name', label: 'Client' },
    { key: 'orders', label: 'Commandes', numeric: true },
    { key: 'revenue', label: 'CA HT', numeric: true },
    { key: 'percent', label: '% du CA', numeric: true },
  ];

  protected readonly rowKey = (row: ClientRow): string => row.key;
  protected readonly empty = { title: 'Aucune vente sur la période.' };
}
