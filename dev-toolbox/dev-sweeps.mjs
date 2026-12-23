/**
 * **Les tâches périodiques de la production, rejouées sur le poste de dev.**
 *
 * En production, un Worker Cloudflare appelle toutes les cinq minutes (et à
 * l'heure) des routes machine de l'API (`apps/lfd-api/container/worker.ts`) :
 * l'arrêt du plan, la boîte d'envoi, l'expiration des commandes impayées… En
 * local, rien ne les jouait. Le 2026-11-02 au matin, le prévisionnel de dev
 * criait « le plan d'aujourd'hui n'a pas été arrêté hier soir » : personne ne
 * l'avait arrêté, parce que l'arrêt automatique n'existe qu'en production.
 *
 * `api-dev.mjs` appelle ces routes au même rythme, avec un jeton qu'il passe à
 * l'API au démarrage. Ce fichier ne porte que la DÉCISION : quelles routes, à
 * quel rythme, et lesquelles on ne rejoue pas — chacune avec sa raison.
 *
 * Tests : `node --test dev-toolbox/__tests__/dev-sweeps.test.mjs`.
 */

/** Toutes les cinq minutes, comme le cron `*\/5` du Worker (`refreshSweeps`). */
export const EVERY_FIVE_MINUTES = [
  "admin/outbox/sweep",
  "admin/production/auto-close",
  // La fournée automatique du fournil (niveaux de suivi, § 3.7).
  "admin/production/tracking/always-green",
  "admin/delivery/off-round/sweep",
  "admin/orders/unsettled-shop-orders/expire",
  // Les remboursements par carte (plan M2, lots P1.b et P1.c) : l'annulation
  // d'une commande payée y passe, l'ancienne route est retirée.
  "admin/card-payments/sweep",
  // Les paiements restés en attente (plan B) : le filet d'un webhook perdu,
  // relu chez le prestataire du compte — en dev, son mode test.
  "admin/card-payments/pending/sweep",
  // Le libellé définitif des intentions (numéro de commande) : reprend les
  // reposes échouées chez le prestataire.
  "admin/card-payments/labels/sweep",
  // Les hausses payées par carte (plan S2, §2.6, §2.7) : appliquer les
  // compléments payés, rattraper un webhook perdu, abandonner au délai.
  "admin/orders/card-increases/sweep",
  "admin/orders/card-increases/expire",
  "admin/vitrine/sweep",
  // Le balayeur des e-mails (S1b) : reprend les envois restés en route.
  "admin/mail/requests/sweep",
  // La surveillance des envois (S8) : sonne la cloche quand Resend se tait.
  "admin/mail/requests/watch",
  // Le planificateur des pros : les colonnes dont l'instant de conversion est atteint.
  "admin/planner/sweep",
  // Les réservations échues du stock de la Folie Shop (plan-stock.md, § 5.4).
  "folie-shop/admin/stock/reservations/sweep",
  // Les sélections échues de Folie Event (folie-event/plan-e4.md, § 5.2).
  "folie-event/admin/selections/sweep",
  // L'effacement des allergies et des célébrations (folie-event/plan-de-table.md, § 11).
  "seating/admin/sweep",
];

/** À chaque heure pile, comme le cron `0 *` du Worker (`hourlySweeps`). */
export const EVERY_HOUR = [
  "admin/orders/settlement-reminders",
  "admin/delivery-notes/sweep",
  // Le rattrapage des premiers paiements par carte (plan M2, §4.3) : sans
  // témoin `payment.card_takeover` il ne fait rien et le dit ; avec, il
  // rapproche les intentions créées depuis le témoin — en dev comme en prod.
  "admin/card-payments/first-payments/replay",
  // Le planificateur des paniers récurrents : les échéances à sept jours.
  "admin/subscriptions/sweep",
];

/**
 * Ce que le Worker appelle et que le poste de dev ne rejoue PAS. Une route
 * ajoutée au Worker sans être rangée ici ni plus haut est signalée au
 * démarrage de l'API de dev (`unclassifiedWorkerPaths`).
 */
export const NOT_IN_DEV = new Map([
  ["admin/recompute", "le recalcul de la croissance : lourd, et rien du parcours n'en dépend"],
  [
    "admin/media/sweep",
    "ramasse les visuels orphelins : effacerait une image déposée en cours d'essai",
  ],
  ["admin/loyalty/sweep", "la nuit de la fidélité : fait expirer des points"],
  ["admin/production/quality/sweep", "purge des photos de contrôle"],
  ["admin/production/journal/sweep", "purge du journal des journées du fournil"],
  [
    "admin/production/provisional-prints/sweep",
    "purge des impressions provisoires des journées passées",
  ],
  ["admin/delivery/journal/sweep", "purge du journal de livraison"],
  ["admin/pim/changes/sweep", "purge du journal du référentiel"],
  ["admin/delivery/geocoding/sweep", "purge du géocodage"],
  ["admin/delivery/positions/sweep", "purge des positions des livreurs"],
  ["admin/contact/messages/anonymization/sweep", "anonymise les demandes clients"],
  [
    "admin/accounting/collection/autopilot",
    "constitue les lots de prélèvement : à jouer à la main quand on l'éprouve",
  ],
  ["admin/outbox/purge", "purge de la boîte d'envoi (à blanc par défaut) : rien à éprouver en dev"],
  [
    "admin/mail/requests/purge",
    "purge du suivi des e-mails (à blanc par défaut) : rien à éprouver en dev",
  ],
  [
    "folie-shop/admin/shipments/lateness-sweep",
    "sonne la cloche des conteneurs et des transferts en retard, la nuit : à jouer à la main quand on l'éprouve",
  ],
  ["admin/company-naf/sweep", "interroge l'annuaire public des entreprises, limité en débit"],
  ["admin/intents/purge", "purge des intentions des gestes : rien à éprouver en dev"],
  [
    "admin/accounting/bank-transfers/consistency",
    "contrôle de cohérence du virement reçu : à jouer à la main quand on l'éprouve",
  ],
  [
    "admin/accounting/monthly-invoices/autopilot",
    "émet les factures du mois : à jouer à la main quand on l'éprouve",
  ],
  [
    "admin/in-house-recaps/run",
    "émet les récapitulatifs des BL des restaurants maison : à jouer à la main quand on l'éprouve",
  ],
]);

export const FIVE_MINUTES_MS = 5 * 60_000;
export const HOUR_MS = 60 * 60_000;

/**
 * Les routes dues à `now`, sachant la dernière passe de chaque rythme
 * (`null` : jamais). Les cinq minutes partent dès la première passe ; l'heure
 * part au premier changement d'heure, comme `0 *` — pas au démarrage, qui
 * relancerait les rappels de règlement à chaque relance de l'API.
 */
export function dueSweeps(now, last) {
  const due = [];
  if (last.fiveMinutes === null || now - last.fiveMinutes >= FIVE_MINUTES_MS) {
    due.push("fiveMinutes");
  }
  const thisHour = Math.floor(now / HOUR_MS);
  if (last.hour !== null && thisHour > Math.floor(last.hour / HOUR_MS)) {
    due.push("hour");
  }
  return due;
}

/** Les routes machine nommées dans le source du Worker. */
export function workerPaths(source) {
  return [...source.matchAll(/["'](admin\/[\w/-]+)["']/gu)].map((match) => match[1]);
}

/** Celles qu'aucune des trois listes ne range. */
export function unclassifiedWorkerPaths(source) {
  const known = new Set([...EVERY_FIVE_MINUTES, ...EVERY_HOUR, ...NOT_IN_DEV.keys()]);
  return [...new Set(workerPaths(source))].filter((path) => !known.has(path));
}
