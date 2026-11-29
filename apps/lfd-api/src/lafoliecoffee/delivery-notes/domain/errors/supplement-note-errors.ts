import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Le bon d'un complément constaté après coup n'est pas né remis
 * (`plan-pointage-avant-facture.md`, § 36 : « un `handOver` strict ») : un
 * bon existait déjà, ou l'aligneur n'a rien créé. Le complément ne part pas
 * sans son bon.
 */
export class SupplementNoteNotBornError extends TechnicalError {
  constructor(orderNumber: string, change: string) {
    super(
      "delivery_notes.supplement.note_not_born",
      `Le bon de livraison du complément ${orderNumber} n'est pas né remis (${change}) : rien n'a été écrit. ` +
        "Signalez ce cas à l'équipe technique avec ce numéro.",
    );
  }
}

/** Le solde d'un complément ne s'est pas posé à sa remise : jamais un complément remis sans solde. */
export class SupplementBillingNotSettledError extends TechnicalError {
  constructor(orderId: string) {
    super(
      "delivery_notes.supplement.billing_not_settled",
      `Le solde du complément ${orderId} ne s'est pas posé à sa remise : rien n'a été écrit. ` +
        "Signalez ce cas à l'équipe technique avec ce numéro.",
    );
  }
}
