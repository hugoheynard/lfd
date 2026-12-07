import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import type { ClosureInvoiceRowView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldBadgeComponent,
  FoldCalloutComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { CollectionProcedureService } from '../../collection-procedure.service';
import { euros } from '../../invoice-dossier-format';
import { clientNames, type ClientNames } from '../client-names';
import { STATUS_VARIANTS, dayLabel, reasonsOf, statusBadgeOf } from './closure-invoices-wording';

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'client', label: 'Client' },
  { key: 'day', label: 'Jour de la facture' },
  { key: 'orders', label: 'Commandes', numeric: true },
  { key: 'ht', label: 'Montant HT', numeric: true },
  { key: 'vat', label: 'Total TVA', numeric: true },
  { key: 'ttc', label: 'Montant TTC', numeric: true },
  { key: 'status', label: 'Statut' },
];

/** Une ligne telle que la table l'écrit — le gabarit n'indexe rien. */
export interface ClosureInvoiceLine extends ClientNames {
  readonly key: string;
  readonly status: ClosureInvoiceRowView['status'];
  readonly day: string;
  readonly orderCount: number;
  readonly ht: string;
  readonly vat: string;
  readonly ttc: string;
  readonly statusLabel: string;
  readonly statusVariant: (typeof STATUS_VARIANTS)[keyof typeof STATUS_VARIANTS];
  readonly number: string | null;
  readonly reasons: readonly string[];
}

/** Une ligne du serveur, mise en mots. */
export function lineOf(row: ClosureInvoiceRowView): ClosureInvoiceLine {
  const badge = statusBadgeOf(row);
  return {
    ...clientNames(row.tradeName, row.legalName),
    key: row.key,
    status: row.status,
    day: dayLabel(row),
    orderCount: row.orderCount,
    ht: row.htCents === null ? '—' : euros(row.htCents),
    vat: row.vatCents === null ? '—' : euros(row.vatCents),
    ttc: euros(row.ttcCents),
    statusLabel: badge.label,
    statusVariant: badge.variant,
    number: row.number,
    reasons: reasonsOf(row),
  };
}

/**
 * **Les factures de la clôture, une ligne par facture** (Hugo, 2026-12-07 ;
 * plan `plan-page-procedure-de-prelevement.md`, § 13) : les émises avec leurs
 * montants figés, puis celles à venir telles que le pointage les range.
 *
 * Se relit quand l'onglet est relu (`stamp` : la vue de l'onglet, nouvelle
 * après « Émettre »). Rien n'est recalculé ici : montants, jours et statuts
 * viennent du serveur.
 */
@Component({
  selector: 'app-closure-invoices',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldCalloutComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
  ],
  templateUrl: './closure-invoices.html',
  styleUrl: './closure-invoices.scss',
})
export class ClosureInvoices {
  readonly legalEntityId = input.required<string>();
  readonly periodClosesAt = input.required<string>();
  /** Change quand l'onglet est relu : la table se relit avec lui. */
  readonly stamp = input<unknown>(null);

  private readonly api = inject(CollectionProcedureService);

  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: ClosureInvoiceLine): string => row.key;

  protected readonly lines = signal<readonly ClosureInvoiceLine[]>([]);
  protected readonly upcoming = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    effect(() => {
      const entity = this.legalEntityId();
      const closesAt = this.periodClosesAt();
      this.stamp();
      void this.load(entity, closesAt);
    });
  }

  private async load(legalEntityId: string, periodClosesAt: string): Promise<void> {
    try {
      const { rows } = await this.api.invoicesTable(legalEntityId, periodClosesAt);
      this.lines.set(rows.map(lineOf));
      this.upcoming.set(
        rows.some((row) => row.status !== 'issued' && row.status !== 'quote_shelved'),
      );
      this.error.set(null);
    } catch (caught) {
      this.error.set(httpErrorMessage(caught, 'Les factures de la clôture sont illisibles.'));
    }
  }
}
