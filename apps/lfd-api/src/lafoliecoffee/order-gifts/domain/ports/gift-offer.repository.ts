import type { GiftOffer } from "../entities/gift-offer.js";

/** Port d'**écriture** des offres cadeau — il prend et rend l'agrégat. */
export abstract class GiftOfferRepository {
  abstract add(offer: GiftOffer): Promise<void>;

  /**
   * L'offre, sa ligne **verrouillée** jusqu'à la fin de l'unité de travail
   * ambiante. Tout ce qui juge une quantité passe par ici : c'est ce verrou qui
   * met à la file deux commandes sur la dernière place. `null` : inconnue.
   */
  abstract lock(id: string): Promise<GiftOffer | null>;

  abstract save(offer: GiftOffer): Promise<void>;
}
