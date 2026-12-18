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

export const FOLIE_EVENT_VALUES: ValueFamily = {
  enums: [TICKET_OFFER_REASON],
};
