import type { CollectionMeans } from "../../../domain/value-objects/collection-means.js";

import type { BillingFollow } from "../../../domain/ports/statement-billing.reader.js";
import { billedPayerOf } from "../../../domain/services/billed-payer.js";
import {
  withPendingProposals,
  withPointage,
} from "../../../domain/services/invoice-group-under-lock.js";
import type { InvoiceIssuanceBlocker } from "../../../domain/services/invoice-issuance-blockers.js";
import type { InvoicingCalendar } from "../../../domain/services/invoicing-calendar.js";
import { invoicingMomentOf } from "../../../domain/services/invoicing-closures.js";
import {
  invoiceGroupKey,
  invoiceKeyOf,
  ordersByPayer,
  planMonthlyInvoices,
  type MandateContext,
  type PayerInvoicePlan,
} from "../../../domain/services/monthly-invoicing.js";
import {
  cycleDaysOf,
  parisDay,
  pendingDayIsInCycle,
  type CycleDays,
  type InvoicingProgress,
} from "../../../domain/services/pending-order-cycle.js";
import { splitForPeriodQuotes } from "../../../domain/services/period-quote-split.js";
import {
  withNeutralSeparations,
  type SeparateOrder,
} from "../../../domain/services/separate-invoices.js";
import type { PayerCommitmentSheet } from "../../../domain/services/public-commitment-blocker.js";
import type { BillingMode } from "../../../domain/value-objects/billing-mode.js";
import type { ClosureOrder, ClosureOutcome } from "../ports/closure-board.reader.js";
import {
  pendingGroup,
  retainedGroup,
  type BoardGroup,
  type GroupJudgement,
} from "./closure-board-group.js";
import { resumedGroups } from "./closure-board-resumed.js";
import { nextPayerClosure } from "./closure-window.js";

/** Le contexte d'une clôture : ce qui range les bons d'un payeur en factures, et ses noms. */
export interface ClosureContext extends MandateContext {
  /** Le moyen de la période de chaque payeur : prélèvement ou virement. */
  readonly collectionMeansOf: (payerId: string) => CollectionMeans;
  readonly commitmentRequirements: ReadonlyMap<string, PayerCommitmentSheet>;
  readonly names: ReadonlyMap<string, string>;
}

/** Tout ce que la vue a lu, une fois pour la fenêtre. */
export interface BoardFacts {
  readonly calendar: InvoicingCalendar;
  readonly orders: readonly ClosureOrder[];
  readonly follows: readonly BillingFollow[];
  readonly progress: InvoicingProgress;
  readonly outcomes: readonly ClosureOutcome[];
  readonly unpointed: ReadonlySet<string>;
  /** Les bons qu'une proposition vivante retient, et depuis quand (§ 29). */
  readonly pendingProposals: ReadonlyMap<string, Date>;
  readonly openStops: ReadonlySet<string>;
  readonly contextAt: (closesAt: Date) => ClosureContext;
  readonly payerBlockers: (payerId: string) => readonly InvoiceIssuanceBlocker[];
  readonly now: Date;
}

/** Une clôture de la vue. */
export interface BoardClosure {
  readonly closesAt: Date;
  readonly issuesAt: Date;
  readonly passed: boolean;
  readonly modes: readonly BillingMode[];
  readonly groups: readonly BoardGroup[];
}

/**
 * **La vue par clôture** (`le-pointage-et-les-rattrapages.md` et
 * § 28) : pour chaque clôture, les factures qui partiront ensemble, rangées
 * comme l'émission les rangerait — sans rien émettre.
 *
 * - **Les bons à venir** : chaque bon de l'assiette va au cycle dont la
 *   facture le prendra (`pendingOrderIsInCycle`, la règle du relevé et du
 *   dossier), puis les bons d'une clôture se découpent par payeur, mandat,
 *   engagement et commande à part (`planMonthlyInvoices`), et le devis de période se juge après
 *   le pointage (`splitForPeriodQuotes`).
 * - **Les clôtures passées retenues** : une issue `blocked` rangée. Tant que
 *   des bons du payeur d'avant cette clôture ne sont pas facturés, elle reste
 *   « retenue » ; sinon « reprise », le jour où une facture les a pris. Le
 *   refus d'une commande à part ne se dit « repris » que par la facture qui
 *   la porte à part (`resumedGroups`).
 *
 * Pur : tout ce qu'il faut est dans `facts`.
 */
export function closureBoard(
  facts: BoardFacts,
  closures: readonly Date[],
): readonly BoardClosure[] {
  const orders = markedOrders(facts);
  return closures.map((closesAt) => {
    const issuesAt = invoicingMomentOf(closesAt);
    return {
      closesAt,
      issuesAt,
      passed: issuesAt.getTime() <= facts.now.getTime(),
      modes: facts.calendar.modesClosingAt(closesAt),
      groups: [
        ...pastRetainedGroups(facts, orders, closesAt),
        ...pendingGroups(facts, orders, closesAt),
      ],
    };
  });
}

/** Les bons de l'assiette, marqués de ce que le pointage et les propositions en disent. */
function markedOrders(facts: BoardFacts): readonly ClosureOrder[] {
  const marked = withPendingProposals(
    withPointage(
      facts.orders.map((row) => row.order),
      facts.unpointed,
    ),
    facts.pendingProposals,
  );
  return facts.orders.map((row, index) => ({ ...row, order: marked[index] ?? row.order }));
}

function pendingGroups(
  facts: BoardFacts,
  orders: readonly ClosureOrder[],
  closesAt: Date,
): readonly BoardGroup[] {
  const { calendar, progress, follows } = facts;
  // Le cycle d'un payeur à cette clôture, ses bornes lues une fois : la
  // réponse ne dépend que du payeur, pas du bon (`null` : il n'y clôt pas).
  const cycles = new Map<string, CycleDays | null>();
  const cycleOf = (payerId: string): CycleDays | null => {
    if (!cycles.has(payerId)) {
      cycles.set(
        payerId,
        calendar.closesFor(payerId, closesAt)
          ? cycleDaysOf(calendar.payerPeriodOf(payerId, closesAt))
          : null,
      );
    }
    return cycles.get(payerId) ?? null;
  };
  const pending = orders.filter((row) => {
    const day = row.settledOn ?? row.order.receivedOn;
    if (day === null) {
      return false;
    }
    const cycle = cycleOf(billedPayerOf(row.order, follows));
    return cycle !== null && pendingDayIsInCycle(day, cycle, progress);
  });
  const context = facts.contextAt(closesAt);
  const issued = issuedKeysAt(facts.outcomes, closesAt);
  const { invoices } = planMonthlyInvoices(
    withNeutralSeparations(
      ordersByPayer(
        pending.map((row) => row.order),
        follows,
      ),
      context.commitmentRequirements,
    ),
    context,
    issued,
  );
  const quoted = new Set(
    splitForPeriodQuotes(invoices, context.commitmentRequirements).toQuote.map(invoiceKeyOf),
  );
  const settledOn = settledOnOf(orders);
  return invoices.map((group) =>
    pendingGroup(group, {
      ...judgementOf(facts, context, group, closesAt, settledOn),
      periodQuote: quoted.has(invoiceKeyOf(group)),
    }),
  );
}

/**
 * Les factures retenues à cette clôture : l'issue `blocked` rangée, et les
 * bons de ce groupe d'avant la clôture que rien n'a encore facturés.
 */
function pastRetainedGroups(
  facts: BoardFacts,
  orders: readonly ClosureOrder[],
  closesAt: Date,
): readonly BoardGroup[] {
  const blocked = facts.outcomes.filter(
    (outcome) => outcome.outcome === "blocked" && outcome.closesAt.getTime() === closesAt.getTime(),
  );
  if (blocked.length === 0) {
    return [];
  }
  const day = parisDay(closesAt);
  const before = orders.filter((row) => (row.settledOn ?? row.order.receivedOn ?? day) < day);
  const context = facts.contextAt(closesAt);
  const { invoices } = planMonthlyInvoices(
    withNeutralSeparations(
      ordersByPayer(
        before.map((row) => row.order),
        facts.follows,
      ),
      context.commitmentRequirements,
    ),
    context,
    new Set(),
  );
  const remaining = new Map(invoices.map((group) => [invoiceKeyOf(group), group]));
  const settledOn = settledOnOf(orders);
  return blocked.flatMap((outcome) => {
    const group = remaining.get(outcomeKeyOf(outcome));
    if (group !== undefined) {
      const judgement = judgementOf(facts, context, group, closesAt, settledOn);
      return [
        retainedGroup(group, { ...judgement, payerName: outcome.payerName }, outcome.message),
      ];
    }
    return resumedGroups(outcome, facts);
  });
}

function judgementOf(
  facts: BoardFacts,
  context: ClosureContext,
  group: PayerInvoicePlan,
  closesAt: Date,
  settledOn: ReadonlyMap<string, string | null>,
): GroupJudgement {
  const next = nextPayerClosure(facts.calendar, group.payerId, closesAt);
  const separateOrder = separateOrderOf(facts, group);
  return {
    payerName: context.names.get(group.payerId) ?? group.payerId,
    ...(separateOrder === undefined ? {} : { separateOrder }),
    // Celui que la facture figera, pas celui de la période : ils diffèrent pour
    // un payeur sans mandat passé au virement depuis.
    collectionMeans: group.means,
    period: facts.calendar.payerPeriodOf(group.payerId, closesAt),
    settledOn,
    openStops: facts.openStops,
    payerBlockers: facts.payerBlockers(group.payerId),
    periodQuote: false,
    nextIssuesAt: next === null ? null : invoicingMomentOf(next),
  };
}

function issuedKeysAt(outcomes: readonly ClosureOutcome[], closesAt: Date): ReadonlySet<string> {
  return new Set(
    outcomes
      .filter(
        (outcome) =>
          outcome.outcome === "issued" && outcome.closesAt.getTime() === closesAt.getTime(),
      )
      .map(outcomeKeyOf),
  );
}

/** La clé de la facture d'une issue rangée. */
function outcomeKeyOf(outcome: ClosureOutcome): string {
  return invoiceGroupKey(
    outcome.payerId,
    outcome.mandateId,
    outcome.budgetCommitment,
    outcome.separateOrder?.orderId,
  );
}

/** La commande à part d'un groupe, nommée par l'un de ses bons. */
function separateOrderOf(
  facts: BoardFacts,
  { separateOrderId }: PayerInvoicePlan,
): SeparateOrder | undefined {
  return separateOrderId === undefined
    ? undefined
    : facts.orders.find((row) => row.separateOrder?.orderId === separateOrderId)?.separateOrder;
}

function settledOnOf(orders: readonly ClosureOrder[]): ReadonlyMap<string, string | null> {
  return new Map(orders.map((row) => [row.order.orderId, row.settledOn]));
}
