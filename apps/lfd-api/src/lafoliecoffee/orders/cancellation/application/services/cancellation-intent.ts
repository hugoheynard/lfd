import type { CustomerCancellationReasonCode } from "@lfd/contracts";

import type { CancellationPolicyApplied } from "../../domain/events/order-cancelled.event.js";
import type { CancellingPrincipal } from "../../domain/ports/cancelling-member.reader.js";
import type { CancellationRecord } from "../../domain/ports/order-cancellation.repository.js";
import type { CancellationActor } from "../../domain/services/cancellation-actor.js";
import type { ObservedCancellationTarget } from "../../domain/services/observed-cancellation.js";

/**
 * Ce qu'une annulation emporte avec elle, en plus de la commande : qui, et
 * pourquoi. Le motif staff est obligatoire (`CancellationReason`, validé par
 * l'appelant) ; celui d'un client est facultatif (lot C6, Q-C6.1).
 */
export interface CancellationIntent {
  readonly actor: CancellationActor;
  readonly reasonText: string | null;
  readonly reasonCode: CustomerCancellationReasonCode | null;
  /** Le délai appliqué à un particulier, figé au fait (C6.5) ; `null` sinon. */
  readonly policy: CancellationPolicyApplied | null;
  /**
   * Le principal par lequel un client a atteint la commande d'un site
   * (`commandes-des-sites.md`, « L'annulation par le principal ») ; absent ou `null` sinon — l'équipe
   * et l'invité ne le posent jamais.
   */
  readonly fromPrincipal?: CancellingPrincipal | null;
}

/**
 * L'écriture de l'annulation. L'équipe : la forme d'avant C6, sans clé
 * `customer` (l'adaptateur écrit `staff`), et la cause d'une annulation
 * constatée quand c'en est une. Un client : sa fiche en `customer`, et
 * `cancelledBy` nul — un client ne constate jamais.
 */
export function recordOf(
  intent: CancellationIntent,
  now: Date,
  observed: ObservedCancellationTarget | null = null,
): CancellationRecord {
  const { actor } = intent;
  if (actor.kind === "staff") {
    const record = { cancelledBy: actor.staffUserId, reason: intent.reasonText, cancelledAt: now };
    return observed === null
      ? record
      : { ...record, observed: { cause: observed.cause, keptOrderId: observed.keptOrderId } };
  }
  return {
    cancelledBy: null,
    reason: intent.reasonText,
    cancelledAt: now,
    customer: { kind: actor.kind, userId: actor.userId, reasonCode: intent.reasonCode },
  };
}
