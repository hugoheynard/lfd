import type { GiftEngagement } from "../entities/gift-offer.js";

/** L'engagement d'une offre, et la part déjà payée. */
export interface GiftOfferStanding extends GiftEngagement {
  readonly paidOrders: number;
}

export const NOTHING_STANDING: GiftOfferStanding = { orders: 0, gifts: 0, paidOrders: 0 };

/**
 * **Compter ce qu'une offre a donné** (C4, C4 bis) : les commandes non annulées
 * qui portent sa ligne, et leurs pièces. Une annulation libère donc d'elle-même.
 *
 * Lu sous le verrou de l'offre (`GiftOfferRepository.lock`), le compte fait
 * foi ; ailleurs, c'est une indication.
 */
export abstract class GiftEngagementsReader {
  /** Une offre que personne n'a eue est absente de la table rendue. */
  abstract standingsOf(
    offerIds: readonly string[],
  ): Promise<ReadonlyMap<string, GiftOfferStanding>>;
}
