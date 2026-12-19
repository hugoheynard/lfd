/**
 * **Les types de sujet d'un e-mail** (plan
 * `documentation/mail/le-sujet-des-e-mails.md`, règle 1) — liste FERMÉE,
 * déclarée par le canal du bloc `mail` : un type neuf s'ajoute par une ligne.
 *
 * Le bloc ne lit jamais l'objet qu'un sujet désigne (`mail → b2b` reste
 * interdit) : il range le couple et le rend à qui le demande.
 */
export const MAIL_SUBJECT_TYPES = [
  "order",
  "account",
  "company",
  "invoice",
  "collection_batch",
  "mandate",
  "customer_request",
  "staff_member",
  "production_day",
  // Le rendez-vous pris (`staff.appointment-booked`) — ajouté le 2026-11-08 :
  // l'alerte a un objet, elle ne s'admet pas sans sujet.
  "appointment",
  // L'abonné du webhook de la vitrine (une agence) à qui part une annonce —
  // ajouté le 2026-11-08 (lot E5) : l'annonce a un objet, ce n'est ni un
  // compte ni une société.
  "vitrine_subscriber",
  // Le paiement du bloc `payment` dont l'équipe est avisée
  // (`staff.link-payment-received`) : le bloc ne connaît pas le sujet qu'il
  // règle, il nomme son propre objet.
  "payment",
  // L'essai du paiement par lien (`staff.pay-link-test`) : le bloc `payment`
  // nomme son propre essai, qui n'est pas encore un paiement.
  "pay_link_test",
  // Le devis de période d'un organisme public (`customer.period-quote`) : il
  // n'est pas encore une facture, il a son propre objet.
  "period_quote",
  // Le panier récurrent auquel s'adresse l'annonce d'une nouvelle version
  // des CGV (`customer.recurring-sales-terms-changed`).
  "recurring_basket",
  // Le récapitulatif des BL d'un restaurant maison (`customer.in-house-recap`) :
  // il remplace la facture, il a son propre objet.
  "in_house_recap",
  // Le devis libre (`customer.quote-sent`) : il n'est pas encore une facture,
  // il a son propre objet.
  "manual_quote",
  // Folie Event (`documentation/folie-event/plan-e2.md`, § 6) : l'inscription,
  // la commande de billets (le sujet `folie_event_order` que `payment`
  // encaisse) et le billet, offert ou annulé, à qui ses e-mails s'adressent.
  "folie_event_registration",
  "folie_event_order",
  "folie_event_ticket",
] as const;

export type MailSubjectType = (typeof MAIL_SUBJECT_TYPES)[number];

/** La longueur maximale d'un identifiant de sujet (règle 1). */
export const MAIL_SUBJECT_ID_MAX = 120;

/**
 * **Ce pour quoi un e-mail part** : un type fermé et un identifiant opaque
 * (« commande `cmd_123` »). Une demande en porte zéro, un ou plusieurs —
 * une facture nomme chacune de ses commandes (règle 2).
 */
export interface MailSubject {
  readonly type: MailSubjectType;
  /** Opaque pour le bloc `mail` : non vide, {@link MAIL_SUBJECT_ID_MAX} caractères au plus. */
  readonly id: string;
}

/** Vrai si `raw` est un type de sujet déclaré. */
export function isMailSubjectType(raw: string): raw is MailSubjectType {
  return MAIL_SUBJECT_TYPES.some((type) => type === raw);
}
