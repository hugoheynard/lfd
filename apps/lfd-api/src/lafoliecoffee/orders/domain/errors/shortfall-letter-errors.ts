import { BusinessError, DomainError } from "../../../../platform/shared/errors/app-error.js";
import { noCustomerMailReasonOf } from "../services/customer-mail-refusal.js";
import type { SettlementVenue } from "../value-objects/settlement-venue.js";

/**
 * Les refus de **« Écrire au client »** après un départ incomplet (plan
 * plan E6d (`documentation/commandes/bon-de-livraison.md`)). Lus par l'équipe :
 * chacun nomme le cas et le geste de sortie, et aucun ne porte l'adresse.
 */

/** Le geste vient APRÈS la décision. */
export class ShortfallLetterWithoutDecisionError extends BusinessError {
  constructor(orderId: string) {
    super(
      "orders.shortfall_letter.not_decided",
      `Aucun départ incomplet n'est décidé pour la commande ${orderId} : il n'y a rien à écrire au client. ` +
        "Décidez d'abord du départ, puis rechargez la commande.",
    );
  }
}

/** Une application tierce ou un organisateur tient la relation avec le client : nous ne lui écrivons pas. */
export class ShortfallLetterWithoutOurRelationError extends BusinessError {
  constructor(reference: string, venue: SettlementVenue | null) {
    super(
      "orders.shortfall_letter.third_party",
      `${noCustomerMailReasonOf(reference, venue)} ` +
        "Passez par l'application ou l'organisateur pour lui annoncer le départ incomplet.",
    );
  }
}

/** Une fois par décision. */
export class ShortfallCustomerAlreadyNotifiedError extends BusinessError {
  constructor(reference: string) {
    super(
      "orders.shortfall_letter.already_sent",
      `Le client de ${reference} a déjà été prévenu de ce départ incomplet : aucun second courriel n'est parti. ` +
        "Rechargez la commande pour voir qui l'a écrit, et quand.",
    );
  }
}

export class ShortfallLetterRequiredError extends DomainError {
  constructor() {
    super(
      "orders.shortfall_letter.required",
      "Le texte du courriel est vide : écrivez ce que le client doit savoir, ou fermez sans rien envoyer.",
    );
  }
}

export class ShortfallLetterTooLongError extends DomainError {
  constructor(max: number) {
    super(
      "orders.shortfall_letter.too_long",
      `Le texte du courriel dépasse ${String(max)} caractères : raccourcissez-le avant d'envoyer.`,
    );
  }
}

/** Le client n'a pas d'adresse lisible : rien ne part, rien n'est tracé. */
export class ShortfallLetterNoRecipientError extends BusinessError {
  constructor(reference: string) {
    super(
      "orders.shortfall_letter.no_recipient",
      `Le client qui a passé ${reference} n'a pas d'adresse lisible : le courriel n'est pas parti. ` +
        "Prévenez-le par téléphone.",
    );
  }
}
