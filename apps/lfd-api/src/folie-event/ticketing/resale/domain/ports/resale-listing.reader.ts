import type { ResaleListingSnapshot } from "../resale-listing.js";

/** Une séance où des billets sont en vente. */
export interface SessionWithListings {
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly sessionId: string;
}

/** **Les annonces, en lecture**, sans verrou. */
export abstract class ResaleListingReader {
  /** L'annonce vivante de chacun de ces billets, par billet. */
  abstract listedOf(
    ticketIds: readonly string[],
  ): Promise<ReadonlyMap<string, ResaleListingSnapshot>>;

  abstract sessionsWithListings(): Promise<readonly SessionWithListings[]>;
}
