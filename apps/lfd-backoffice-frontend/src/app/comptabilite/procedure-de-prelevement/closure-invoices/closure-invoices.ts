import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import type {
  ClosureBalanceView,
  ClosureInvoiceRowView,
  MonthlyInvoiceView,
  ProcedureOrderStatusView,
  ProcedureOrderView,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldBadgeComponent,
  FoldCalloutComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldDataTableRowDetailDirective,
  FoldElementTitleComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { separateOrderMention } from '../../../commandes/separate-invoice';
import { CollectionProcedureService } from '../../collection-procedure.service';
import { euros } from '../../invoice-dossier-format';
import { ClosureBalance } from '../closure-balance/closure-balance';
import { clientNames, type ClientNames } from '../client-names';
import { ProcedureOrders } from '../procedure-orders/procedure-orders';
import { onlyStatus, ordersByInvoice, type InvoiceWithOrders } from './invoice-orders';
import {
  commitmentLabel,
  issuedFactsByNumber,
  type IssuedInvoiceFacts,
} from './issued-invoice-facts';
import {
  paymentBadgeOf,
  STATUS_VARIANTS,
  dayLabel,
  reasonsOf,
  statusBadgeOf,
} from './closure-invoices-wording';

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'client', label: 'Client' },
  { key: 'payment', label: 'Règlement' },
  { key: 'day', label: 'Facture · échéance' },
  { key: 'orders', label: 'Bons', numeric: true },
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
  /** « À part : CMD-12 » ; `null` : la facture habituelle du client. */
  readonly separate: string | null;
  readonly reasons: readonly string[];
}

/** Une ligne et le tiroir de ses commandes. */
export interface ClosureInvoiceGroup extends ClosureInvoiceLine {
  readonly orders: readonly ProcedureOrderView[];
  readonly payment: ReturnType<typeof paymentBadgeOf>;
  /** « échéance le 21 déc. 2026 » ; `null` pour une facture à venir. */
  readonly due: string | null;
  /** Mandat, engagement, retard, bons laissés dehors — au-dessus des bons ; vide : rien à dire. */
  readonly facts: readonly string[];
  /** Une commande est au nom d'un autre que le payeur : un sous-compte, à nommer. */
  readonly severalClients: boolean;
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
    separate: separateOrderMention(row.separateOrder),
    reasons: reasonsOf(row),
  };
}

/** La ligne d'une facture avec ses commandes. */
function groupOf(
  { row, orders }: InvoiceWithOrders,
  issued: ReadonlyMap<string, IssuedInvoiceFacts>,
): ClosureInvoiceGroup {
  const known = row.number === null ? undefined : issued.get(row.number);
  const mandate = row.payment?.mandateReference ?? null;
  const commitment = known?.commitment ?? commitmentLabel(undefined, row.commitmentNumber ?? null);
  return {
    ...lineOf(row),
    orders,
    payment: paymentBadgeOf(row.payment),
    due: known === undefined || known.due === '—' ? null : known.due,
    facts: [
      mandate === null ? null : `Mandat ${mandate}`,
      commitment === null ? null : `Engagement ${commitment}`,
      known?.late ?? null,
      known?.unbillable ?? null,
    ].filter((fact) => fact !== null),
    severalClients: orders.some((order) => order.companyName !== row.legalName),
  };
}

/**
 * **Les factures de la clôture, une ligne par facture** (Hugo, 2026-12-07 ;
 * plan `plan-page-procedure-de-prelevement.md`, § 13) : les émises avec leurs
 * montants figés, puis celles à venir telles que le pointage les range. Les
 * commandes de chacune sont dans son tiroir, replié (Hugo, 2026-12-15) ; celles
 * qu'aucune facture ne porte se listent dessous. Un statut choisi dans les
 * chiffres clés réduit les deux, et ouvre les tiroirs qu'il laisse.
 *
 * Se relit quand l'onglet est relu (`stamp` : la vue de l'onglet, nouvelle
 * après « Émettre »). Rien n'est recalculé ici : montants, jours et statuts
 * viennent du serveur.
 */
@Component({
  selector: 'app-closure-invoices',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ClosureBalance,
    FoldBadgeComponent,
    FoldCalloutComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldDataTableRowDetailDirective,
    FoldElementTitleComponent,
    ProcedureOrders,
  ],
  templateUrl: './closure-invoices.html',
  styleUrl: './closure-invoices.scss',
})
export class ClosureInvoices {
  readonly legalEntityId = input.required<string>();
  readonly periodClosesAt = input.required<string>();
  /** Change quand l'onglet est relu : la table se relit avec lui. */
  readonly stamp = input<unknown>(null);
  /** Les commandes de la période, toutes : le rangement est fait ici. */
  readonly orders = input<readonly ProcedureOrderView[]>([]);
  /** Les factures émises de la clôture : échéance, engagement, retard. */
  readonly issued = input<readonly MonthlyInvoiceView[]>([]);
  /** Le statut choisi dans les chiffres clés ; `null` : tous. */
  readonly filter = input<ProcedureOrderStatusView | null>(null);

  private readonly api = inject(CollectionProcedureService);

  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: ClosureInvoiceLine): string => row.key;

  /** `null` tant que la table n'a pas répondu : aucune commande n'est encore « sans facture ». */
  private readonly table = signal<readonly ClosureInvoiceRowView[] | null>(null);

  private readonly grouped = computed(() =>
    onlyStatus(ordersByInvoice(this.table() ?? [], this.orders()), this.filter()),
  );
  protected readonly lines = computed(() => {
    const issued = issuedFactsByNumber(this.issued(), this.periodClosesAt());
    return this.grouped().invoices.map((invoice) => groupOf(invoice, issued));
  });
  /** Les commandes sans facture ; toutes quand la table est illisible. */
  protected readonly others = computed(() =>
    this.table() === null && this.error() === null ? [] : this.grouped().others,
  );
  protected readonly upcoming = computed(() =>
    (this.table() ?? []).some((row) => row.status !== 'issued' && row.status !== 'quote_shelved'),
  );

  /** Les tiroirs ouverts : aucun à l'arrivée, ceux que le filtre laisse quand on en pose un. */
  protected readonly expanded = linkedSignal<
    ProcedureOrderStatusView | null,
    ReadonlySet<string | number>
  >({
    source: this.filter,
    computation: (status) =>
      new Set(status === null ? [] : untracked(this.lines).map((line) => line.key)),
  });
  /** Le bilan de la clôture ; `null` : aucune facture, ou une réponse d'avant ce champ. */
  protected readonly balance = signal<ClosureBalanceView | null>(null);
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
      const { rows, balance } = await this.api.invoicesTable(legalEntityId, periodClosesAt);
      this.table.set(rows);
      this.balance.set(balance !== undefined && balance.invoiceCount > 0 ? balance : null);
      this.error.set(null);
    } catch (caught) {
      this.error.set(httpErrorMessage(caught, 'Les factures de la clôture sont illisibles.'));
    }
  }
}
