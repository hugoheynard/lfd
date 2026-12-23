import type { ResaleListingSnapshot } from "../resale-listing.js";

/** Une séance où des billets sont en vente. */
export interface SessionWithListings {
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly sessionId: string;
}

/** Ce qui se vend à un événement, ou à un seul tarif d'une séance. */
export interface FreeListingsScope {
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly sessionId?: string;
  readonly ticketTypeId?: string;
}

/** **Les annonces, en lecture**, sans verrou. */
export abstract class ResaleListingReader {
  /** L'annonce vivante de chacun de ces billets, par billet. */
  abstract listedOf(
    ticketIds: readonly string[],
  ): Promise<ReadonlyMap<string, ResaleListingSnapshot>>;

  /** La vente de chacun de ces billets, s'il est vendu, par billet. */
  abstract soldOf(
    ticketIds: readonly string[],
  ): Promise<ReadonlyMap<string, ResaleListingSnapshot>>;

  /**
   * Les annonces vivantes que personne ne tient, d'un billet encore valable, les
   * plus anciennes d'abord : la file de ce qui peut se vendre.
   */
  abstract freeOf(scope: FreeListingsScope): Promise<readonly ResaleListingSnapshot[]>;

  abstract byId(listingId: string): Promise<ResaleListingSnapshot | null>;

  abstract sessionsWithListings(): Promise<readonly SessionWithListings[]>;
}
