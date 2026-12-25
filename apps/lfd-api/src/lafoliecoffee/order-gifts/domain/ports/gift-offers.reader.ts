import type { OrderClientele } from "@lfd/contracts";

import type { GiftOffer } from "../entities/gift-offer.js";

/** Les offres ouvertes — ce que la passation et la boutique lisent. */
export abstract class OpenGiftOffersReader {
  /**
   * Ouvertes à cette clientèle à cet instant, **la plus ancienne d'abord**
   * (par début). Une seule lecture, vide presque toujours. Ne dit pas s'il en
   * reste.
   */
  abstract openTo(clientele: OrderClientele, at: Date): Promise<readonly GiftOffer[]>;
}

/** Toutes les offres — ce que l'équipe lit, archivées comprises. */
export abstract class GiftOffersReader {
  /** La plus récemment créée d'abord. */
  abstract list(): Promise<readonly GiftOffer[]>;
  abstract find(id: string): Promise<GiftOffer | null>;
}
