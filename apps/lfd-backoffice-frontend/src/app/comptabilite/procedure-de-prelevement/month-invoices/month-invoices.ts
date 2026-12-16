import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  type MonthlyClosureBatchView,
  type MonthlyClosureView,
  type MonthlyInvoiceAutopilotRunView,
} from '@lfd/backoffice-contracts';
import {
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { longDay, periodWithModes } from '../../collection-month-wording';
import { euros, instant } from '../../invoice-dossier-format';

const QUOTE_COLUMNS: readonly FoldTableColumn[] = [
  { key: 'number', label: 'Devis' },
  { key: 'payer', label: 'Payeur' },
  { key: 'orders', label: 'Bons', numeric: true },
  { key: 'total', label: 'Total TTC', numeric: true },
  { key: 'shelved', label: 'Rangé et envoyé' },
];

/** Un devis de période en attente de son engagement, dans la carte d'une clôture. */
export interface MonthlyQuoteRow {
  readonly key: string;
  /** `D-20261031-1 · v2`. */
  readonly number: string;
  readonly payerCompanyId: string;
  readonly payerName: string;
  readonly orderCount: number;
  readonly total: string;
  readonly shelved: string;
}

/** L'état d'un lot dans la carte d'une clôture — les mots de l'écran, pas ceux de la banque. */
const BATCH_STATE: Readonly<Record<MonthlyClosureBatchView['status'], string>> = {
  constituted: 'préparé, à déposer',
  deposited: 'déposé',
  cancelled: 'annulé',
  rejected_by_bank: 'rejeté par la banque, à préparer de nouveau',
};

/** « Lot du 1er au 4 octobre 2026 — B2B : préparé, à déposer, 2 ligne(s), 211,00 € ». */
export function batchSentence(batch: MonthlyClosureBatchView): string {
  return (
    `Lot ${batch.periodLabel} — ${batch.scheme} : ${BATCH_STATE[batch.status]}, ` +
    `${String(batch.lineCount)} ligne(s), ${euros(batch.totalCents)}`
  );
}

/** La tentative automatique du mois, en une phrase. */
export function autopilotSentence(run: MonthlyInvoiceAutopilotRunView): string {
  const at = instant(run.ranAt);
  const detail = run.message === null ? '' : ` — ${run.message}`;
  switch (run.outcome) {
    case 'issued':
      return `Factures émises automatiquement le ${at}${detail}.`;
    case 'nothing_to_invoice':
      return `Émission automatique tentée le ${at} : rien à facturer${detail}.`;
    case 'not_yet_open':
      return `Émission automatique tentée le ${at} : la facture par période n’était pas encore en service.`;
    case 'failed':
      return `Émission automatique en échec le ${at}${detail}. Le bouton la reprend.`;
    case 'pending':
      return `Émission automatique commencée le ${at} et interrompue : le bouton la reprend.`;
  }
}

/**
 * **La clôture** sous la table de ses factures : ses lots en une phrase, la
 * tentative automatique, les devis de période qui attendent leur engagement.
 * Les factures, émises et retenues, sont dans la table du dessus
 * (`ClosureInvoices`) et nulle part ailleurs (Hugo, 2026-12-15).
 *
 * Son titre dit les modes qui y closent quand ils sont mêlés (M4c).
 */
@Component({
  selector: 'app-month-invoices',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
  ],
  templateUrl: './month-invoices.html',
  styleUrl: './month-invoices.scss',
})
export class MonthInvoices {
  readonly view = input.required<MonthlyClosureView | null>();
  /** La clôture du lot à préparer : la carte le dit dans son titre. */
  readonly toPrepare = input(false);
  /** L'échec de la lecture : il ne coûte que cette carte. */
  readonly error = input<string | null>(null);

  protected readonly quoteColumns = QUOTE_COLUMNS;
  protected readonly rowKey = (row: { readonly key: string }): string => row.key;

  protected readonly title = computed(() => {
    const view = this.view();
    const period = view === null ? '' : periodWithModes(view.periodLabel, view.modes);
    return `La clôture ${period}`;
  });

  protected readonly subtitle = computed(() => {
    const view = this.view();
    if (view === null) {
      return '';
    }
    const lead = this.toPrepare() ? 'La clôture du lot à préparer. ' : '';
    return (
      `${lead}Clôture du ${longDay(view.periodClosesAt)}. Une facture par payeur et par mandat, ` +
      `émise le ${longDay(view.issuableFrom)} à 23h55 ; le lot de la clôture les prélève.`
    );
  });

  /** Les lots de cette clôture, en une phrase chacun. */
  protected readonly batches = computed(() =>
    (this.view()?.batches ?? []).map((batch) => ({
      key: batch.batchId,
      text: batchSentence(batch),
    })),
  );

  /** Pourquoi la clôture n'a pas de lot — jamais un vide muet. */
  protected readonly noBatch = computed(() => {
    const view = this.view();
    if (view === null) {
      return '';
    }
    return view.reached
      ? 'Aucun lot préparé pour cette clôture.'
      : `Le lot se prépare après la clôture du ${longDay(view.periodClosesAt)}.`;
  });

  /** Le mois se clôt avant la mise en service : il garde l'arrêté du lot. */
  protected readonly notYetOpen = computed(() => {
    const view = this.view();
    if (view === null || view.open) {
      return null;
    }
    return view.floorAt === null
      ? 'La date de mise en service de la facture par période est absente : prévenir la technique.'
      : `La facture par période est en service à partir du ${longDay(view.floorAt)} ; ` +
          `les bons d’avant gardent l’arrêté de facturation du lot.`;
  });

  /**
   * Les devis de période de la clôture qui attendent leur engagement
   * (`plan-clients-publics-chorus.md`, § 6 sexies) : leurs commandes n'ont
   * pas de facture, et sans eux le payeur disparaîtrait de la carte.
   */
  protected readonly quotes = computed((): readonly MonthlyQuoteRow[] =>
    (this.view()?.periodQuotes ?? []).map((quote) => ({
      key: quote.quoteId,
      number: `${quote.number} · v${String(quote.version)}`,
      payerCompanyId: quote.payerCompanyId,
      payerName: quote.payerName,
      orderCount: quote.orderCount,
      total: euros(quote.totalCents),
      shelved: instant(quote.createdAt),
    })),
  );

  protected readonly autopilot = computed(() => {
    const run = this.view()?.autopilotRun ?? null;
    return run === null ? null : autopilotSentence(run);
  });
}
