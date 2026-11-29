import { BusinessError, DomainError } from "../../../../../platform/shared/errors/app-error.js";
import {
  observedClosureRefusalOf,
  type ObservedClosureBlock,
} from "../services/observed-cancellation-refusal.js";

/**
 * Les refus de l'**annulation constatée** (`plan-pointage-avant-facture.md`,
 * §§ 29–30), en plus de ceux de l'annulation (`OrderNotCancellableError`).
 */

/** Un atelier, la tournée ou la garde du doublon refusent : rien n'est écrit. */
export class ObservedClosureRefusedError extends BusinessError {
  constructor(
    readonly orderId: string,
    readonly block: ObservedClosureBlock,
  ) {
    super(`orders.observed_cancel.${block.kind}`, observedClosureRefusalOf(block));
  }
}

/**
 * La commande a changé depuis que l'auteur l'a vue (§ 30 B2). Avant la
 * fermeture du paiement par carte, rien n'est touché ; après — la course
 * assumée d'un total révisé entre les deux contrôles —, l'intention est close
 * et la commande reste vivante, sans moyen de paiement.
 */
export class ObservedSeenChangedError extends BusinessError {
  constructor(
    readonly orderId: string,
    readonly cardClosed: boolean,
  ) {
    super(
      cardClosed
        ? "orders.observed_cancel.seen_changed_card_closed"
        : "orders.observed_cancel.seen_changed",
      cardClosed
        ? "La commande a changé depuis la proposition, et son paiement par carte a été clos : envoyez au client un nouveau lien de paiement, ou proposez de nouveau. Rien n'a été annulé."
        : "La commande a changé depuis la proposition (total, règlement ou encaissement) : rien n'a été annulé. Proposez de nouveau.",
    );
  }
}

/** Un doublon nomme la commande que l'on garde. */
export class ObservedKeptOrderRequiredError extends DomainError {
  constructor() {
    super(
      "orders.observed_cancel.kept_order_required",
      "Un doublon nomme la commande que l'on garde : choisissez-la.",
    );
  }
}

/** Une commande gardée n'a de sens que pour un doublon. */
export class ObservedKeptOrderUnexpectedError extends DomainError {
  constructor(readonly observedCause: string) {
    super(
      "orders.observed_cancel.kept_order_unexpected",
      "Seul un doublon nomme une commande gardée : retirez-la, ou choisissez la cause « doublon ».",
    );
  }
}
