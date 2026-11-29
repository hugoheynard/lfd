import { BusinessError, TechnicalError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Le solde d'une commande engagée ne s'est pas corrigé : son bon ne doit pas
 * monter de version sous un montant facturable resté faux.
 */
export class SettledBillingNotCorrectedError extends BusinessError {
  constructor(reference: string) {
    super(
      "delivery_notes.billing.engaged",
      `La commande ${reference} est déjà facturée, relevée ou prélevée : son montant facturable ne se corrige plus, ` +
        "et son bon de livraison n'a pas été réécrit. L'avoir émis par l'équipe n'existe pas encore.",
    );
  }
}

/** La commande dont le solde se corrige n'a pas été relue, ou son écriture a perdu. */
export class SettledBillingVanishedError extends TechnicalError {
  constructor(orderId: string) {
    super(
      "delivery_notes.billing.vanished",
      `Le solde de la commande ${orderId} n'a pas pu être écrit après la correction de son livré : rien n'a été corrigé. ` +
        "Signalez-le à l'équipe technique avec ce numéro.",
    );
  }
}
