import type { MailResourceCard } from "@lfd/mail-blocks";

import type { B2bMails } from "../mail-templates.js";

/**
 * Les liens qu'un e-mail fournit. Le bouton du modèle n'a ici que son nom
 * court : sa description EST `ctaDestination` (`sections/*-mail-layouts.ts`),
 * une seule source. Le lien secondaire porte sa fiche entière.
 */
export interface MailLinkCards {
  readonly cta?: { readonly label: string };
  readonly secondaryLink?: MailResourceCard;
}

/** La page « mes billets » de Folie Event, le jeton dans l'adresse. */
const FOLIE_EVENT_TICKETS = { label: "Ses billets de la soirée" };

/** La liste des commandes : là où mènent les quatre boutons « Voir ma commande ». */
const ORDER_LIST = { label: "Liste de ses commandes" };

/**
 * **Les liens de chaque e-mail** (plan `plan-editeur-par-blocs.md`, § 24, R1),
 * lus dans les gabarits le 2026-11-07. Exhaustive : un e-mail ajouté au
 * registre ne compile pas sans son entrée ; le test tient l'accord avec ses
 * sections (`cta`, `secondaryLink`).
 */
export const MAIL_LINK_CARDS: { readonly [K in keyof B2bMails]: MailLinkCards } = {
  "customer.order-placed": { cta: ORDER_LIST },
  "customer.order-ready": { cta: ORDER_LIST },
  "customer.delivery-en-route": { cta: ORDER_LIST },
  "customer.order-delayed": { cta: ORDER_LIST },
  "customer.order-not-collected": {},
  "customer.order-placed-with-your-email": {},
  "customer.payment-failed": { cta: { label: "Reprendre le règlement" } },
  "customer.payment-expired": {},
  "customer.order-modification-failed": {},
  "customer.order-cancelled": {},
  "customer.order-payment-link": { cta: { label: "Lien de règlement" } },
  "customer.invoice-issued": { cta: { label: "Ses factures" } },
  "customer.credit-note-issued": { cta: { label: "Ses factures" } },
  "customer.quote-sent": {},
  "customer.period-quote": {},
  "customer.in-house-recap": {},
  "customer.collection-notice": {},
  "customer.mandate-to-sign": {},
  "customer.access-opened": {
    cta: { label: "Connexion à la boutique" },
    secondaryLink: {
      label: "Choisir un mot de passe",
      description:
        "Son lien à usage unique pour choisir un mot de passe, quand le bouton mène à la connexion par code.",
    },
  },
  "customer.company-attached": {},
  "customer.holder-transferred": {},
  "customer.login-method-linked": {},
  "customer.password-reset": { cta: { label: "Nouveau mot de passe" } },
  "customer.marketing-confirm": { cta: { label: "Confirmer l'inscription" } },
  "customer.sub-account-activity": {},
  "customer.sub-account-gesture": {},
  "customer.order-change-applied": {},
  "customer.order-revised": { cta: { label: "Voir ma commande" } },
  "customer.order-change-refused": {},
  "customer.order-shortfall": {},
  "customer.order-shortfall-refunded": {},
  "customer.recurring-sales-terms-changed": { cta: { label: "Mes paniers récurrents" } },
  "staff.appointment-booked": { cta: { label: "Le rendez-vous" } },
  "staff.account-alert": { cta: { label: "Alertes du compte" } },
  "staff.invited": { cta: { label: "Choisir son mot de passe" } },
  "ops.deploy-check": {},
  "staff.password-reset": { cta: { label: "Nouveau mot de passe" } },
  "staff.access-suspended": {},
  "staff.access-restored": { cta: { label: "Accueil du back-office" } },
  "staff.production-dossier": {},
  "staff.production-dossier-updated": {},
  "staff.support-requested": {},
  "staff.customer-request": { cta: { label: "La demande du client" } },
  "staff.link-payment-received": { cta: { label: "Ce que le paiement règle" } },
  "staff.pay-link-test": { cta: { label: "La page de paiement d'essai" } },
  "agency.vitrine-notice": {},
  "folie-event.tickets": { cta: FOLIE_EVENT_TICKETS },
  "folie-event.already-registered": { cta: FOLIE_EVENT_TICKETS },
  "folie-event.ticket-links": {},
  "folie-event.reminder": { cta: FOLIE_EVENT_TICKETS },
  "folie-event.ticket-cancelled": {},
  "folie-event.event-cancelled": {},
  "folie-event.session-rescheduled": { cta: FOLIE_EVENT_TICKETS },
  "folie-event.offered": { cta: FOLIE_EVENT_TICKETS },
  "folie-event.transfer-offered": { cta: { label: "Accepter le billet donné" } },
  "folie-event.transfer-accepted": {},
  "folie-event.ticket-resold": {},
  "folie-event.team-message": { cta: FOLIE_EVENT_TICKETS },
};
