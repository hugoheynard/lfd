import type { OfferLinkSnapshot } from "../offer-link.js";

export interface ListedOfferLink extends OfferLinkSnapshot {
  readonly claimed: number;
}

export abstract class OfferLinksReader {
  /** Du plus récent au plus ancien. */
  abstract of(eventId: string, legalEntityId: string): Promise<readonly ListedOfferLink[]>;
}
