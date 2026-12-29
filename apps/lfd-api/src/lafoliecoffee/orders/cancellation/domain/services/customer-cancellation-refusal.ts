import type { CustomerCancellationRefusal } from "@lfd/contracts";

import type { SettlementVenue } from "../../../domain/value-objects/settlement-venue.js";
import { BILLED_BY_ORGANIZER_PHRASE } from "../../../domain/services/billed-by-organizer.js";
import type { CancellationBlock } from "./order-cancellation.js";

/**
 * **Les refus de la règle staff, dits à un client** (doc
 * `documentation/commandes/annulation/annulation-par-le-client.md`, C6.7).
 *
 * Le noyau lève les erreurs staff ; le client en reçoit la traduction. Aucune
 * phrase ne cite le motif staff, une autre commande par son numéro (le refus
 * C3b le fait côté staff : côté client, il se tait), ni le fournil comme
 * acteur.
 */
export const CUSTOMER_REFUSAL_PHRASES: Readonly<Record<CustomerCancellationRefusal, string>> = {
  already_cancelled: "Cette commande est déjà annulée.",
  in_preparation:
    "Votre commande est déjà en préparation : elle ne peut plus être annulée. Contactez-nous si besoin.",
  ready: "Votre commande est prête : elle ne peut plus être annulée.",
  fulfilled: "Votre commande est déjà retirée : elle ne peut plus être annulée.",
  partially_handed_over:
    "Une partie de votre commande est déjà retirée : elle ne peut plus être annulée. Contactez-nous pour le reste.",
  too_late: "Il est trop tard pour annuler en ligne. Contactez-nous.",
  payment_in_progress:
    "Un paiement est en cours sur cette commande. Réessayez dans quelques minutes.",
  paid_just_now:
    "Votre paiement vient d'aboutir. Rechargez la page pour annuler avec remboursement.",
  not_recorded:
    "Nous n'avons pas pu annuler votre commande. Rien n'a été prélevé de plus ; réessayez dans un instant.",
  invoiced: "Cette commande est déjà facturée : elle ne s'annule plus en ligne. Contactez-nous.",
  voucher_reused:
    "Le bon utilisé sur cette commande a déjà resservi : contactez-nous pour l'annuler.",
  account_required: "Connectez-vous pour gérer cette commande.",
  account_disabled: "Cette commande ne peut pas être gérée en ligne. Contactez la boutique.",
  billed_by_organizer: BILLED_BY_ORGANIZER_PHRASE,
  not_allowed:
    "Cette commande ne peut pas être annulée depuis votre compte. Contactez la boutique.",
};

/**
 * **Réglée ailleurs, annulée ailleurs** (décidé par Hugo le 2026-12-18) : une
 * commande prépayée à la caisse de la boutique ou par une application tierce ne
 * s'annule pas depuis l'espace du client — le remboursement se fait là où
 * l'argent a été pris, et seule l'équipe sait le dire. Facturée hors de
 * l'application, elle se demande à l'organisateur de l'événement. La phrase du refus, ou `null` si le client peut annuler lui-même.
 */
export function settledElsewherePhraseOf(venue: SettlementVenue | null): string | null {
  switch (venue) {
    case "shop_till_prepaid":
      return "Cette commande a été réglée à la boutique : l'annulation se demande à la boutique.";
    case "third_party_app":
      return "Cette commande a été réglée par une application : l'annulation se demande à la boutique.";
    case "billed_outside":
      return BILLED_BY_ORGANIZER_PHRASE;
    case "shop_till":
    case null:
      return null;
  }
}

/**
 * Le code du même refus. L'organisateur d'un événement a le sien : l'espace
 * client doit dire à qui s'adresser, là où `not_allowed` retire le bouton sans
 * un mot.
 */
export function settledElsewhereRefusalOf(
  venue: SettlementVenue | null,
): CustomerCancellationRefusal | null {
  if (settledElsewherePhraseOf(venue) === null) {
    return null;
  }
  return venue === "billed_outside" ? "billed_by_organizer" : "not_allowed";
}

/**
 * La commande est finie — annulée ou retirée : cela se dit avant de renvoyer à
 * l'organisateur, qui n'y peut plus rien.
 */
export function isClosedBlock(block: CancellationBlock): boolean {
  return block.kind === "already_cancelled" || block.kind === "fulfilled";
}

const SHORT_DAY = new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit",
  month: "2-digit",
  timeZone: "Europe/Paris",
});
const SHORT_TIME = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

/** « … c'était possible jusqu'au JJ/MM à HH:mm. » — sans échéance, la phrase courte. */
export function tooLatePhraseOf(until: Date | null): string {
  if (until === null) {
    return CUSTOMER_REFUSAL_PHRASES.too_late;
  }
  return (
    "Il est trop tard pour annuler en ligne : c'était possible jusqu'au " +
    `${SHORT_DAY.format(until)} à ${SHORT_TIME.format(until)}. Contactez-nous.`
  );
}

/**
 * Le refus client d'un blocage de la règle — `null` pour un brouillon : un
 * client ne voit pas un brouillon, l'appelant répond 404.
 *
 * `refund_in_flight` se dit comme un paiement en cours : un remboursement
 * attend son issue, et c'est le même geste de sortie (réessayer plus tard).
 */
export function customerRefusalOf(block: CancellationBlock): CustomerCancellationRefusal | null {
  switch (block.kind) {
    case "draft":
      return null;
    case "already_cancelled":
    case "ready":
    case "fulfilled":
    case "paid_just_now":
      return block.kind;
    case "inscribed":
    case "delivery_after_plan":
    case "delivery_bin":
      return "in_preparation";
    case "packed":
      return "ready";
    // Le créneau est passé sans retrait : l'annulation n'a plus d'objet.
    case "no_show":
      return "too_late";
    case "partially_handed_over":
    case "remainder_handed_over":
      return "partially_handed_over";
    case "state_changed":
      return "not_recorded";
    case "refund_in_flight":
      return "payment_in_progress";
    case "voucher_remainder_engaged":
    case "voucher_remainder_cancelled":
      return "voucher_reused";
    case "invoiced":
    case "collecting":
    case "collected":
    case "written_off":
    case "returned_before":
    case "settled_otherwise":
    case "engagement_unknown":
      return "invoiced";
  }
}
