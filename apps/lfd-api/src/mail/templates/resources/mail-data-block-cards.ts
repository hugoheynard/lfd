import type { MailDataBlockId, MailDataBlockResource } from "@lfd/mail-blocks";

import type { B2bMails } from "../mail-templates.js";

/** La fiche d'un bloc de données : ce qu'il montre, et quand il s'affiche. */
export type MailDataBlockCard = Omit<MailDataBlockResource, "block">;

/** Les blocs de données d'un e-mail, et ce que chacun montre dans CET e-mail. */
export type MailDataBlockCards = { readonly [B in MailDataBlockId]?: MailDataBlockCard };

/**
 * Le QR de retrait. Il encode le jeton de retrait que la commande expose
 * (`exposedHandoverToken`) : une livraison en a un aussi, le livreur le
 * scanne (`issuesHandoverToken`, vérifié le 2026-11-07).
 */
const PICKUP_QR: MailDataBlockCard = {
  label: "Code de retrait (QR)",
  description:
    "Le QR que l'équipe scanne au comptoir, ou le livreur à la porte, avec le numéro de commande en légende.",
};

/**
 * La commande « prête » peut partir avant son règlement par carte : sans
 * jeton exposé, pas de QR (`exposedHandoverToken`, vérifié le 2026-11-07).
 * L'accusé, lui, ne part qu'une commande au compte ou payée
 * (`settlementDecidedAtPlacement`, puis `order.paid`) : il a toujours son QR.
 */
const SETTLED_PICKUP_QR: MailDataBlockCard = {
  ...PICKUP_QR,
  condition:
    "Seulement pour une commande réglée — payée par carte, portée au compte ou gratuite ; absent tant que le règlement par carte est attendu.",
};

/** La soirée d'un e-mail de Folie Event : quand, et où quand elle a un lieu. */
const FOLIE_EVENT_OCCASION: MailDataBlockCard = {
  label: "La soirée",
  description: "Le jour et l'heure de la séance, à l'heure de Paris, et le lieu.",
};

/** La soirée, son organisateur, et le QR de chaque billet (`plan-e2.md`, § 6). */
const FOLIE_EVENT_TICKETS: MailDataBlockCards = {
  summary: {
    label: "La soirée",
    description: "Le jour et l'heure de la séance, à l'heure de Paris, le lieu et l'organisateur.",
  },
  image: {
    label: "Un QR par billet",
    description:
      "Le QR signé de chaque billet, avec son tarif et son code en légende : c'est lui qu'on montre à l'entrée.",
  },
};

/** Un report : à qui a payé des billets donnés depuis, la date sans aucun QR. */
const FOLIE_EVENT_REISSUED_TICKETS: MailDataBlockCards = {
  ...FOLIE_EVENT_TICKETS,
  image: {
    label: "Un QR par billet réémis",
    description: "Le QR signé de chaque nouveau billet, avec son tarif et son code en légende.",
    condition:
      "Seulement pour qui tient ses billets ; absent pour qui les a payés puis donnés : le QR est à leur nouveau porteur.",
  },
};

/** L'itinéraire vers le point de retrait (`pickupItinerary`). */
const ITINERARY: MailDataBlockCard = {
  label: "Itinéraire vers la boutique",
  description: "Le lien d'itinéraire vers le point de retrait.",
  condition:
    "Seulement pour un retrait dont on connaît l'adresse du point de retrait ; absent pour une livraison.",
};

/** Un récapitulatif d'une seule ligne. */
const ONE_LINE_SUMMARY = (label: string): MailDataBlockCard => ({
  label: "Récapitulatif",
  description: `Une ligne : ${label}.`,
});

/**
 * **Les blocs de données de chaque e-mail** (plan `plan-editeur-par-blocs.md`,
 * § 24, R1) : ce que le récapitulatif, le QR et l'itinéraire montrent, lu
 * dans les libellés de leurs sections le 2026-11-07. Ils se placent, ils ne
 * s'écrivent pas. Le test tient l'accord avec les blocs déclarés, et la
 * condition d'affichage avec les rendus : un bloc absent d'un cas ou d'une
 * situation la déclare, un bloc toujours rendu n'en déclare pas.
 */
export const MAIL_DATA_BLOCK_CARDS: { readonly [K in keyof B2bMails]: MailDataBlockCards } = {
  "customer.order-placed": {
    summary: {
      label: "Récapitulatif de la commande",
      description:
        "Le jour, le retrait ou la livraison avec son créneau, le contenu, les remises, le bon de fidélité, la TVA et le total selon le règlement.",
    },
    image: PICKUP_QR,
    itinerary: ITINERARY,
  },
  "customer.order-ready": {
    summary: {
      label: "Récapitulatif de la commande",
      description: "Où retirer la commande et son contenu.",
    },
    image: SETTLED_PICKUP_QR,
    itinerary: ITINERARY,
  },
  "customer.delivery-en-route": {
    summary: {
      label: "Récapitulatif de la livraison",
      description: "La commande, l'adresse livrée et le créneau.",
    },
  },
  "customer.order-delayed": {
    summary: { label: "Récapitulatif", description: "La commande et où la retirer." },
  },
  "customer.order-not-collected": {
    summary: { label: "Récapitulatif", description: "La commande et son point de retrait." },
  },
  "customer.order-placed-with-your-email": {},
  "customer.payment-failed": { summary: ONE_LINE_SUMMARY("le montant à régler") },
  "customer.payment-expired": { summary: ONE_LINE_SUMMARY("le montant non débité") },
  "customer.order-modification-failed": { summary: ONE_LINE_SUMMARY("le complément rendu") },
  "customer.order-cancelled": {},
  "customer.order-payment-link": { summary: ONE_LINE_SUMMARY("le montant à régler") },
  "customer.invoice-issued": {
    summary: {
      label: "Récapitulatif de la facture",
      description:
        "Le numéro, la date, la période, le destinataire, l'échéance, le règlement et le total TTC.",
    },
  },
  "customer.quote-sent": {
    summary: {
      label: "Récapitulatif du devis",
      description: "Le numéro, la date, la validité, le destinataire et le total TTC.",
    },
  },
  "customer.credit-note-issued": {
    summary: {
      label: "Récapitulatif de l'avoir",
      description:
        "Le numéro, la facture corrigée, la date, le destinataire, le motif et le total TTC.",
    },
  },
  "customer.in-house-recap": {
    summary: {
      label: "Récapitulatif des BL",
      description: "Le numéro du récapitulatif et le mois qu'il couvre.",
    },
  },
  "customer.period-quote": {
    summary: {
      label: "Récapitulatif du devis",
      description:
        "Le numéro, la version, la période, l'organisme destinataire, le code service s'il y en a un, et le total TTC.",
    },
  },
  "customer.collection-notice": {
    summary: {
      label: "Récapitulatif du prélèvement",
      description:
        "Le montant, la date, ce qui est réglé (arrêté ou factures), le créancier, son identifiant (ICS) et la référence du mandat (RUM).",
    },
  },
  "customer.mandate-to-sign": {
    summary: {
      label: "Références du mandat",
      description: "La référence du mandat (RUM), l'identifiant créancier (ICS) et le créancier.",
    },
  },
  "customer.access-opened": {},
  "customer.company-attached": {},
  "customer.holder-transferred": {},
  "customer.login-method-linked": {},
  "customer.password-reset": {},
  "customer.marketing-confirm": {},
  "customer.sub-account-activity": {
    summary: {
      label: "Récapitulatif de la commande du site",
      description: "Le site, la commande, son jour et son montant TTC.",
    },
  },
  "customer.sub-account-gesture": {
    summary: {
      label: "Récapitulatif du geste",
      description: "Le site, et la référence de ce sur quoi porte le geste quand il en a une.",
    },
  },
  "customer.order-change-applied": { summary: ONE_LINE_SUMMARY("le nouveau total TTC") },
  "customer.order-revised": {
    summary: {
      label: "Le détail à jour",
      description:
        "Le récapitulatif de la passation, sur la commande modifiée : le jour, le retrait ou la livraison, le contenu, les remises, la TVA et le total selon le règlement.",
    },
  },
  "customer.order-change-refused": { summary: ONE_LINE_SUMMARY("le mot de notre équipe") },
  "customer.order-shortfall": {},
  "customer.order-shortfall-refunded": { summary: ONE_LINE_SUMMARY("le montant remboursé") },
  "customer.recurring-sales-terms-changed": {},
  "staff.appointment-booked": {},
  "staff.account-alert": {},
  "staff.invited": {},
  "ops.deploy-check": {},
  "staff.password-reset": {},
  "staff.access-suspended": {},
  "staff.access-restored": {},
  "staff.production-dossier": {},
  "staff.production-dossier-updated": {},
  "staff.support-requested": {},
  "staff.customer-request": {},
  "staff.link-payment-received": {},
  "staff.pay-link-test": {},
  "agency.vitrine-notice": {},
  "folie-event.tickets": FOLIE_EVENT_TICKETS,
  "folie-event.already-registered": { summary: FOLIE_EVENT_OCCASION },
  "folie-event.ticket-links": {},
  "folie-event.reminder": { summary: FOLIE_EVENT_OCCASION },
  "folie-event.ticket-cancelled": {
    summary: {
      ...FOLIE_EVENT_OCCASION,
      description: `${FOLIE_EVENT_OCCASION.description} Puis le code du billet.`,
    },
  },
  "folie-event.event-cancelled": { summary: FOLIE_EVENT_OCCASION },
  "folie-event.session-rescheduled": FOLIE_EVENT_REISSUED_TICKETS,
  "folie-event.offered": FOLIE_EVENT_TICKETS,
  "folie-event.transfer-offered": {
    summary: {
      ...FOLIE_EVENT_OCCASION,
      description: `${FOLIE_EVENT_OCCASION.description} Puis le tarif et l'organisateur.`,
    },
  },
  "folie-event.transfer-accepted": { summary: FOLIE_EVENT_OCCASION },
  "folie-event.ticket-resold": { summary: FOLIE_EVENT_OCCASION },
  "folie-event.team-message": { summary: FOLIE_EVENT_OCCASION },
};
