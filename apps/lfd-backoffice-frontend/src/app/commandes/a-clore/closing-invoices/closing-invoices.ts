import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { PointageClosureView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldDataTableRowDetailDirective,
  FoldDataTableRowNoteDirective,
  FoldElementTitleComponent,
  FoldLinkComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';
import { day } from '../../../comptabilite/invoice-dossier-format';
import { MonthlyInvoicesService } from '../../../comptabilite/monthly-invoices.service';
import { countOf, issueOutcomeFor } from '../../../comptabilite/pointage-wording';
import { NotifyService } from '../../../notify.service';
import { CompanyCell } from '../../../shared/company-cell/company-cell';
import { GestureIntents } from '../../../shared/gesture-intents';
import { openOrderSheet } from '../../rattrapages/order-sheet-panel/open-order-sheet';
import { invoiceLines, type ClosingInvoiceLine, type ClosingOrderLine } from '../closing-cycles';

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'client', label: 'Facture de' },
  { key: 'period', label: 'Période' },
  { key: 'total', label: 'Total TTC', numeric: true },
  { key: 'state', label: 'État' },
  { key: 'action', label: '' },
];

const ORDER_COLUMNS: readonly FoldTableColumn[] = [
  { key: 'received', label: 'Reçu le' },
  { key: 'order', label: 'Bon' },
  { key: 'total', label: 'Total TTC', numeric: true },
  { key: 'state', label: 'État' },
  { key: 'action', label: '' },
];

/** Le geste « Pointer tout », à côté des clés de facture et de bon. */
const ALL = 'all';

/**
 * **Les factures d'un cycle, une ligne chacune** : le client, le montant, où
 * elle en est, et le geste qui lui manque. Ses bons sont dessous, repliés.
 *
 * On pointe un bon, tous ceux d'une facture, ou tous ceux du cycle : le serveur refuse le lot entier
 * si l'un a un écart, donc seuls les bons sans écart partent. Un écart se règle
 * sur la fiche de la commande, que son numéro ouvre en panneau.
 */
@Component({
  selector: 'app-closing-invoices',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CompanyCell,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldDataTableRowDetailDirective,
    FoldDataTableRowNoteDirective,
    FoldElementTitleComponent,
    FoldLinkComponent,
  ],
  templateUrl: './closing-invoices.html',
  styleUrl: './closing-invoices.scss',
})
export class ClosingInvoices {
  readonly cycle = input.required<PointageClosureView>();
  readonly legalEntityId = input.required<string>();
  readonly search = input('');
  /** Relit le cycle après un geste ; attendue, pour qu'aucun bouton ne se rouvre trop tôt. */
  readonly reload = input.required<() => Promise<void>>();

  private readonly api = inject(AccountingAdjustmentsService);
  private readonly invoices = inject(MonthlyInvoicesService);
  private readonly permissions = inject(PermissionsStore);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly intents = new GestureIntents();

  protected readonly columns = COLUMNS;
  protected readonly orderColumns = ORDER_COLUMNS;
  protected readonly lines = computed(() => invoiceLines(this.cycle(), this.search()));
  protected readonly canValidate = computed(() =>
    this.permissions.can('b2b_accounting_adjustments:write'),
  );
  protected readonly canIssue = computed(() => this.permissions.can('b2b_accounting:write'));
  /** Le geste en vol : une facture ou un bon. */
  protected readonly busy = signal<string | null>(null);
  protected readonly all = ALL;
  /** Ce que « Pointer tout » n'a pas pu pointer, client par client, avec sa raison. */
  protected readonly refusals = signal<readonly string[]>([]);
  /** Les factures que la table montre et qui ont des bons sans écart à pointer. */
  private readonly pointable = computed(() =>
    this.lines().filter((line) => line.state !== 'resumed' && line.validable.length > 0),
  );
  protected readonly pointableCount = computed(() =>
    this.pointable().reduce((total, line) => total + line.validable.length, 0),
  );
  protected readonly expanded = signal<ReadonlySet<string | number>>(new Set());
  protected readonly nothing = computed(() =>
    this.search().trim() === ''
      ? {
          title: 'Aucune facture pour ce cycle',
          subtitle: 'Les bons remis y apparaîtront, rangés par facture.',
        }
      : {
          title: 'Aucun client ne correspond',
          subtitle: 'Ni enseigne ni raison sociale ne contient cette recherche dans ce cycle.',
        },
  );

  protected readonly lineKey = (line: ClosingInvoiceLine): string => line.key;
  protected readonly orderKey = (line: ClosingOrderLine): string => line.orderId;
  protected readonly hasReasons = (line: ClosingInvoiceLine): boolean => line.reasons.length > 0;

  // Le contexte d'un `foldCell` n'est pas typé : on entre par des méthodes qui
  // rendent la ligne typée.
  protected invoice(line: ClosingInvoiceLine): ClosingInvoiceLine {
    return line;
  }
  protected bon(line: ClosingOrderLine): ClosingOrderLine {
    return line;
  }
  protected received(line: ClosingOrderLine): string {
    return line.order.receivedOn === null ? '—' : day(line.order.receivedOn);
  }

  protected async openOrder(orderId: string): Promise<void> {
    await openOrderSheet(this.panels, orderId);
    await this.reload()();
  }

  /** Pointe ces bons d'une facture. La clé suit le contenu : un rejeu n'écrit pas deux fois. */
  protected async validate(
    line: ClosingInvoiceLine,
    orders: readonly ClosingOrderLine[],
    key: string,
  ): Promise<void> {
    if (orders.length === 0) return;
    await this.gesture(
      key,
      async () => {
        await this.point(line, orders);
        this.notify.success(`${countOf(orders.length, 'bon pointé', 'bons pointés')}.`);
      },
      'Les bons n’ont pas pu être pointés.',
    );
  }

  /**
   * Pointe tous les bons sans écart que la table montre, une facture après
   * l'autre : le serveur juge par client. Une facture refusée n'arrête pas les
   * suivantes ; elle est nommée à la fin et ses bons restent à pointer.
   */
  protected async validateAll(): Promise<void> {
    const lines = this.pointable();
    if (lines.length === 0) return;
    await this.gesture(
      ALL,
      async () => {
        let done = 0;
        const refused: string[] = [];
        for (const line of lines) {
          try {
            await this.point(line, line.validable);
            done += line.validable.length;
          } catch (caught) {
            const reason = httpErrorMessage(caught, 'les bons n’ont pas pu être pointés.');
            refused.push(`${line.tradeName ?? line.payerName} : ${reason}`);
          }
        }
        if (done > 0) this.notify.success(`${countOf(done, 'bon pointé', 'bons pointés')}.`);
        this.refusals.set(refused);
      },
      'Les bons n’ont pas pu être pointés.',
    );
  }

  private async point(
    line: ClosingInvoiceLine,
    orders: readonly ClosingOrderLine[],
  ): Promise<void> {
    const orderIds = orders.map((order) => order.orderId).sort();
    const subject = `point:${line.payerCompanyId}:${line.closesAt}:${orderIds.join(',')}`;
    await this.api.pointOrders(
      line.closesAt,
      line.payerCompanyId,
      { orderIds, note: '' },
      this.intents.keyFor(subject),
    );
    this.intents.done(subject);
  }

  protected async retract(order: ClosingOrderLine): Promise<void> {
    const subject = `retract:${order.orderId}`;
    await this.gesture(
      order.orderId,
      async () => {
        await this.api.retractPointage(order.orderId, this.intents.keyFor(subject));
        this.intents.done(subject);
        this.notify.success(`Le bon ${order.orderNumber} est de nouveau à pointer.`);
      },
      'Le pointage n’a pas pu être retiré.',
    );
  }

  /** La route émet toute la clôture ; on ne dit que ce qui est arrivé à cette facture. */
  protected async issue(line: ClosingInvoiceLine): Promise<void> {
    await this.gesture(
      line.key,
      async () => {
        const report = await this.invoices.issue({
          legalEntityId: this.legalEntityId(),
          periodClosesAt: line.closesAt,
        });
        const outcome = issueOutcomeFor(report, line.payerCompanyId, line.separateOrderId);
        if (outcome.issued) this.notify.success(outcome.text);
        else this.notify.refused(new Error(outcome.text), outcome.text);
      },
      'La facture n’a pas pu être émise.',
    );
  }

  private async gesture(key: string, run: () => Promise<void>, fallback: string): Promise<void> {
    if (this.busy() !== null) return;
    this.busy.set(key);
    this.refusals.set([]);
    try {
      await run();
      await this.reload()();
    } catch (caught) {
      this.notify.error(caught, fallback);
    } finally {
      this.busy.set(null);
    }
  }
}
