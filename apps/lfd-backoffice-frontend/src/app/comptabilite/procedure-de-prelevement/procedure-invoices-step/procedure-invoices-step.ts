import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import type {
  CollectionProcedureInvoicesView,
  ProcedureOrderStatusView,
} from '@lfd/backoffice-contracts';
import { FoldButtonComponent, FoldCalloutComponent } from 'fold-ng';

import { CardInvoiceSignals } from '../card-invoice-signals/card-invoice-signals';
import { ClosureInvoices } from '../closure-invoices/closure-invoices';
import { MonthInvoices } from '../month-invoices/month-invoices';
import { ProcedureOrders } from '../procedure-orders/procedure-orders';
import {
  FIGURE_LABELS,
  FIGURE_ORDER,
  figureOf,
  invoicesSentence,
  issueLabel,
  sendLabel,
} from './procedure-invoices-wording';

/**
 * **Onglet 3 — les factures de LA période de la procédure** (Hugo,
 * 2026-10-24, refondu le même jour) :
 *
 * 1. une phrase d'état et trois chiffres clés, qui filtrent la liste ;
 * 2. « Émettre les factures des réceptions confirmées (N) », seulement si N > 0 ;
 *    « Envoyer N factures aux clients » quand des émises sont retenues (§ 14) ;
 * 3. les factures de la clôture, une ligne par facture, émises et à venir
 *    (Hugo, 2026-12-07 ; plan § 13), ses commandes repliées dessous (Hugo,
 *    2026-12-15), puis celles qui n'ont pas de facture ;
 * 4. la carte de la clôture (ses factures, ses signalements, ses lots) ;
 * 5. les factures carte qui ne sont pas parties.
 *
 * Les commandes écartées du lot vivent dans l'onglet « Fichier de
 * prélèvement ». L'état, les statuts et les nombres viennent du serveur
 * (`view`) : rien n'est recalculé ici. « Émettre » et « Envoyer » remontent à la
 * page, qui appelle le geste et relit l'état.
 */
@Component({
  selector: 'app-procedure-invoices-step',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CardInvoiceSignals,
    ClosureInvoices,
    FoldButtonComponent,
    FoldCalloutComponent,
    MonthInvoices,
    ProcedureOrders,
  ],
  templateUrl: './procedure-invoices-step.html',
  styleUrl: './procedure-invoices-step.scss',
})
export class ProcedureInvoicesStep {
  readonly view = input.required<CollectionProcedureInvoicesView>();
  /** L'entité de la procédure ; `null` : la table des factures ne se lit pas. */
  readonly legalEntityId = input<string | null>(null);
  readonly canWrite = input(false);
  readonly pending = input(false);

  /** La clôture à émettre (ISO). */
  readonly issue = output<string>();
  /** La clôture dont envoyer les factures retenues (ISO, plan § 14). */
  readonly send = output<string>();

  /** Le statut qui filtre la liste ; `null` : toutes. */
  protected readonly filter = signal<ProcedureOrderStatusView | null>(null);

  protected readonly sentence = computed(() => invoicesSentence(this.view()));

  /** Les partielles ne se montrent que s'il y en a : elles n'appellent aucun geste. */
  protected readonly figures = computed(() =>
    FIGURE_ORDER.map((status) => ({
      status,
      count: figureOf(this.view().figures, status),
      label: FIGURE_LABELS[status],
    })).filter((figure) => figure.status !== 'awaiting_remainder' || figure.count > 0),
  );

  /** La table des factures porte les commandes ; `null` : elle ne se lit pas, la liste nue la remplace. */
  protected readonly invoicesTable = computed(() => {
    const closure = this.view().closure;
    const legalEntityId = this.legalEntityId();
    return legalEntityId !== null && closure !== null && closure.open
      ? { legalEntityId, periodClosesAt: closure.periodClosesAt }
      : null;
  });

  protected readonly orders = computed(() => {
    const active = this.filter();
    const all = this.view().orders;
    return active === null ? all : all.filter((order) => order.status === active);
  });

  /** La clôture émettable : atteinte, en service, et des réceptions confirmées à facturer. */
  protected readonly issuable = computed(() => {
    const closure = this.view().closure;
    const count = this.view().issuableCount;
    return this.canWrite() && closure !== null && closure.open && closure.reached && count > 0
      ? {
          closesAt: closure.periodClosesAt,
          label: issueLabel(count, this.view().upcomingInvoices?.toIssue ?? null),
        }
      : null;
  });

  /** Des factures émises retenues : « Envoyer N factures aux clients », sous l'écriture. */
  protected readonly sendable = computed(() => {
    const closure = this.view().closure;
    const count = this.view().toSendCount ?? 0;
    return this.canWrite() && closure !== null && count > 0
      ? { closesAt: closure.periodClosesAt, label: sendLabel(count) }
      : null;
  });

  protected onSend(closesAt: string): void {
    this.send.emit(closesAt);
  }

  protected onIssue(closesAt: string): void {
    this.issue.emit(closesAt);
  }

  protected toggle(status: ProcedureOrderStatusView): void {
    this.filter.update((active) => (active === status ? null : status));
  }
}
