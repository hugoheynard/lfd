import { BusinessError, TechnicalError } from "../../../../../platform/shared/errors/app-error.js";

/**
 * **Ce que la validation dit quand le geste n'a pas abouti**
 * (`plan-pointage-avant-facture.md`, § 30, B1 et S5) — une phrase par issue,
 * pour qui vient de cliquer « Valider ».
 */

/** Une autre validation tient le geste : aucune transition. */
export class ProposalExecutionInFlightError extends BusinessError {
  constructor(cause: unknown) {
    super(
      "accounting.proposal.execution_in_flight",
      "Une validation est en cours : rechargez dans un instant pour voir son sort.",
      cause,
    );
  }
}

/** Le registre des intentions a déjà vu ce geste avec d'autres valeurs : une anomalie, aucune transition. */
export class ProposalExecutionMismatchError extends TechnicalError {
  constructor(cause: unknown) {
    super(
      "accounting.proposal.execution_mismatch",
      "La validation de cette proposition a déjà été lancée avec d'autres valeurs : rien de plus " +
        "n'a été fait. Signalez ce cas à l'équipe technique.",
      cause,
    );
  }
}

/** Une panne : la proposition attend de nouveau. Le geste a pu commencer — l'intention Stripe fermée. */
export class ProposalExecutionInterruptedError extends BusinessError {
  constructor(cause: unknown) {
    super(
      "accounting.proposal.execution_interrupted",
      "La validation n'a pas abouti : validez de nouveau pour l'achever.",
      cause,
    );
  }
}

/** Le propriétaire a refusé le geste : la proposition est close sur son refus. */
export class ProposalExecutionFailedError extends BusinessError {
  constructor(ownerMessage: string, cause: unknown) {
    super(
      "accounting.proposal.execution_failed",
      `La validation a été refusée, et la proposition est close : ${ownerMessage} Proposez de nouveau si un geste reste à faire.`,
      cause,
    );
  }
}
