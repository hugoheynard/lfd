import type { CollectionMeans } from "../../../domain/value-objects/collection-means.js";
import { instantToLocal } from "@lfd/contracts";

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
import type { PayerCommitmentSheet } from "../../../domain/services/public-commitment-blocker.js";
import type { BillingMode } from "../../../domain/value-objects/billing-mode.js";
import type { InvoiceBudgetCommitment } from "../../../../../invoicing/channels/body/index.js";
import type { ClosureOrder, ClosureOutcome } from "../ports/closure-board.reader.js";
import {
  pendingGroup,
  retainedGroup,
  type BoardGroup,
  type GroupJudgement,
} from "./closure-board-group.js";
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
 *   dossier), puis les bons d'une clôture se découpent par payeur, mandat et
 *   engagement (`planMonthlyInvoices`), et le devis de période se juge après
 *   le pointage (`splitForPeriodQuotes`).
 * - **Les clôtures passées retenues** : une issue `blocked` rangée. Tant que
 *   des bons du payeur d'avant cette clôture ne sont pas facturés, elle reste
 *   « retenue » ; sinon « reprise », le jour où une facture les a pris.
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
  return marked.map((order, index) => ({
    order,
    settledOn: facts.orders[index]?.settledOn ?? null,
  }));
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
    ordersByPayer(
      pending.map((row) => row.order),
      follows,
    ),
    context,
    issued,
  );
  const quoted = new Set(
    splitForPeriodQuotes(invoices, context.commitmentRequirements).toQuote.map(keyOf),
  );
  const settledOn = settledOnOf(orders);
  return invoices.map((group) =>
    pendingGroup(group, {
      ...judgementOf(facts, context, group, closesAt, settledOn),
      periodQuote: quoted.has(keyOf(group)),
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
    ordersByPayer(
      before.map((row) => row.order),
      facts.follows,
    ),
    context,
    new Set(),
  );
  const remaining = new Map(invoices.map((group) => [keyOf(group), group]));
  const settledOn = settledOnOf(orders);
  return blocked.map((outcome) => {
    const key = invoiceGroupKey(outcome.payerId, outcome.mandateId, outcome.budgetCommitment);
    const group = remaining.get(key);
    if (group !== undefined) {
      const judgement = judgementOf(facts, context, group, closesAt, settledOn);
      return retainedGroup(group, { ...judgement, payerName: outcome.payerName }, outcome.message);
    }
    return resumedGroup(facts, outcome);
  });
}

/** Retenue à sa clôture, ses bons facturés depuis : « reprise le … ». */
function resumedGroup(facts: BoardFacts, outcome: ClosureOutcome): BoardGroup {
  const later = facts.outcomes
    .filter(
      (other) =>
        other.outcome === "issued" &&
        other.payerId === outcome.payerId &&
        other.closesAt.getTime() > outcome.closesAt.getTime(),
    )
    .map((other) => other.recordedAt.getTime());
  return {
    payerId: outcome.payerId,
    payerName: outcome.payerName,
    collectionMeans: null,
    mandateReference: null,
    budgetCommitmentNumber: commitmentNumberOf(outcome.budgetCommitment),
    period: facts.calendar.payerPeriodOf(outcome.payerId, outcome.closesAt),
    orders: [],
    toPointCount: 0,
    verdict: "resumed",
    orderBlockers: [],
    payerBlockers: [],
    periodQuote: false,
    retainedUntil: null,
    resumedOn: later.length === 0 ? null : instantToLocal(new Date(Math.min(...later))).day,
    retainedMessage: outcome.message,
  };
}

function judgementOf(
  facts: BoardFacts,
  context: ClosureContext,
  group: PayerInvoicePlan,
  closesAt: Date,
  settledOn: ReadonlyMap<string, string | null>,
): GroupJudgement {
  const next = nextPayerClosure(facts.calendar, group.payerId, closesAt);
  return {
    payerName: context.names.get(group.payerId) ?? group.payerId,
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
      .map((outcome) =>
        invoiceGroupKey(outcome.payerId, outcome.mandateId, outcome.budgetCommitment),
      ),
  );
}

function settledOnOf(orders: readonly ClosureOrder[]): ReadonlyMap<string, string | null> {
  return new Map(orders.map((row) => [row.order.orderId, row.settledOn]));
}

function keyOf(group: Pick<PayerInvoicePlan, "payerId" | "mandate" | "budgetCommitment">): string {
  return invoiceGroupKey(group.payerId, group.mandate?.mandateId ?? null, group.budgetCommitment);
}

function commitmentNumberOf(commitment: InvoiceBudgetCommitment | null): string | null {
  const number = commitment?.number ?? "";
  return number === "" ? null : number;
}
