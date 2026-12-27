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
  event_cancelled: 'Événement annulé',
  session_removed: 'Séance retirée du programme',
  resale_gone: 'Un billet en revente n’était plus à vendre',
});

/** De qui l'équipe a renvoyé les billets (`folie_event_ticket.resent`). */
export const TICKET_HOLDER_KIND = domain('détenteur de billets', {
  registration: 'Une inscription',
  purchase: 'Une commande',
});

/** Pourquoi l'équipe rembourse (`folie_event_purchase.refunded`). */
export const REFUND_REASON = domain('motif d’un remboursement', {
  team_gesture: 'Geste de l’équipe',
  paid_unfulfilled: 'Payée sans billets',
  buyer_request: 'Demande de l’acheteur',
  event_cancelled: 'Événement annulé',
  rescheduled_refund: 'Séance reportée, à la demande de l’acheteur',
  resold: 'Billet revendu à un autre client',
});

/** Ce qu'un remboursement rend (`folie_event_purchase.refunded`). */
export const REFUND_SCOPE = domain('portée d’un remboursement', {
  tickets: 'Des billets',
  whole_purchase: 'Toute la commande',
});

/** À quel prix un billet se revend (`folie_event_event.resale_changed`). */
export const RESALE_PRICE = domain('prix de revente d’un billet', {
  current: 'Le prix du moment',
  paid: 'Le prix payé par le vendeur',
  seller: 'Le prix du vendeur, au plus celui qu’il a payé',
});

/** Quand un billet en revente se propose (`folie_event_event.resale_changed`). */
export const RESALE_OPENING = domain('ouverture de la revente', {
  sold_out: 'Quand le tarif n’a plus de place',
  always: 'Toujours',
});

/** Ce que signe une clé des billets (`folie_event_ticketing_key.*`). */
export const TICKETING_KEY_PURPOSE = domain('usage d’une clé des billets', {
  ticket_qr: 'Le QR des billets',
  access_link: 'Les liens envoyés par e-mail',
});

export const FOLIE_EVENT_VALUES: ValueFamily = {
  enums: [
    TICKET_OFFER_REASON,
    PURCHASE_UNFULFILLED_REASON,
    TICKET_HOLDER_KIND,
    REFUND_REASON,
    REFUND_SCOPE,
    RESALE_PRICE,
    RESALE_OPENING,
    TICKETING_KEY_PURPOSE,
  ],
};
