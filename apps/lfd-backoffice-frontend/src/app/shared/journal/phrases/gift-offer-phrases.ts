import type { JournalFactType } from '@lfd/backoffice-contracts/journal-facts';

import type { Noun, Phrase } from '../phrase';

import { onSubject, onSubjectChanges } from './referential-support';

/**
 * **Les offres cadeau** (`order_gift_offer.*`, famille `commerce`, plan
 * `documentation/promotions/plan-cadeaux-de-commande.md`). La phrase nomme le
 * geste et l'article offert ; le détail dit le seuil, le maximum, la clientèle et
 * les dates.
 */

const GIFT_OFFER: Noun = { the: 'l’offre cadeau', a: 'une offre cadeau' };

export const GIFT_OFFER_PHRASES = {
  'order_gift_offer.created': onSubject('a créé', GIFT_OFFER),
  'order_gift_offer.edited': onSubjectChanges(GIFT_OFFER),
  'order_gift_offer.paused': onSubject('a suspendu', GIFT_OFFER),
  'order_gift_offer.resumed': onSubject('a repris', GIFT_OFFER),
  'order_gift_offer.archived': onSubject('a archivé', GIFT_OFFER),
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
