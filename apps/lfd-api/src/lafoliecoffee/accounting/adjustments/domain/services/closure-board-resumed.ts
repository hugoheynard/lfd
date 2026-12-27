import { instantToLocal } from "@lfd/contracts";

import type { InvoiceBudgetCommitment } from "../../../../../invoicing/channels/body/index.js";
import type { InvoicingCalendar } from "../../../domain/services/invoicing-calendar.js";
import type { ClosureOutcome } from "../ports/closure-board.reader.js";
import type { BoardGroup } from "./closure-board-group.js";

/** Ce qu'il faut pour dire un refus repris : les issues de la fenêtre, et la période du payeur. */
interface ResumptionFacts {
  readonly outcomes: readonly ClosureOutcome[];
  readonly calendar: InvoicingCalendar;
}

/**
 * Retenue à sa clôture, ses bons facturés depuis : « reprise le … ».
 *
 * Le refus d'une commande à part n'est repris que par la facture qui la porte
 * à part : sa marque retirée ou sa commande annulée, aucune ne viendra, et le
 * refus ne se montre plus. À l'inverse, la facture à part d'une autre commande
 * ne reprend pas un refus de la facture habituelle.
 */
export function resumedGroups(
  outcome: ClosureOutcome,
  facts: ResumptionFacts,
): readonly BoardGroup[] {
  const separate = outcome.separateOrder;
  const later = facts.outcomes
    .filter(
      (other) =>
        other.outcome === "issued" &&
        other.payerId === outcome.payerId &&
        other.separateOrder?.orderId === separate?.orderId &&
        (separate === undefined
          ? other.closesAt.getTime() > outcome.closesAt.getTime()
          : // Émise à la même clôture sous un mandat corrigé : une autre clé, la même commande.
            other.closesAt.getTime() >= outcome.closesAt.getTime()),
    )
    .map((other) => other.recordedAt.getTime());
  if (separate !== undefined && later.length === 0) {
    return [];
  }
  const resumedAt = later.length === 0 ? null : new Date(Math.min(...later));
  return [resumedGroup(outcome, facts, resumedAt)];
}

function resumedGroup(
  outcome: ClosureOutcome,
  facts: ResumptionFacts,
  resumedAt: Date | null,
): BoardGroup {
  return {
    payerId: outcome.payerId,
    payerName: outcome.payerName,
    collectionMeans: null,
    mandateReference: null,
    budgetCommitmentNumber: commitmentNumberOf(outcome.budgetCommitment),
    ...(outcome.separateOrder === undefined ? {} : { separateOrder: outcome.separateOrder }),
    period: facts.calendar.payerPeriodOf(outcome.payerId, outcome.closesAt),
    orders: [],
    toPointCount: 0,
    verdict: "resumed",
    orderBlockers: [],
    payerBlockers: [],
    periodQuote: false,
    retainedUntil: null,
    resumedOn: resumedAt === null ? null : instantToLocal(resumedAt).day,
    retainedMessage: outcome.message,
  };
}

function commitmentNumberOf(commitment: InvoiceBudgetCommitment | null): string | null {
  const number = commitment?.number ?? "";
  return number === "" ? null : number;
}
