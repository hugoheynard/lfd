import { domain, type ValueFamily } from './value-domain';

/** **Folie Event** — la billetterie (famille `folieEvent`). */

/** Pourquoi des billets sont offerts. */
export const TICKET_OFFER_REASON = domain('motif d’un billet offert', {
  artist: 'Artiste',
  press: 'Presse',
  partner: 'Partenaire',
  commercial: 'Commercial',
  other: 'Autre',
});

/** Pourquoi une commande payée n'a pas donné de billets (`folie_event_purchase.unfulfilled`). */
export const PURCHASE_UNFULFILLED_REASON = domain('raison d’une commande payée sans billets', {
  no_seat: 'Plus de place après la fin du délai',
  event_cancelled: 'Soirée annulée',
  session_removed: 'Séance retirée du programme',
});

/** De qui l'équipe a renvoyé les billets (`folie_event_ticket.resent`). */
export const TICKET_HOLDER_KIND = domain('détenteur de billets', {
  registration: 'Une inscription',
  purchase: 'Une commande',
});

export const FOLIE_EVENT_VALUES: ValueFamily = {
  enums: [TICKET_OFFER_REASON, PURCHASE_UNFULFILLED_REASON, TICKET_HOLDER_KIND],
};
