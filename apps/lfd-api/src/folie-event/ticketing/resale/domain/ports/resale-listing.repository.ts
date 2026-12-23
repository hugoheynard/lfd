import type { ResaleListing } from "../resale-listing.js";

/** **Les annonces, en écriture** (`plan-e6.md`, § 6.2), dans la transaction de l'appelant. */
export abstract class ResaleListingRepository {
  /**
   * @returns `false` : le billet est déjà en vente
   *   (`resale_listing_one_listed_per_ticket`) ; rien n'est écrit.
   */
  abstract add(listing: ResaleListing): Promise<boolean>;

  /** Les annonces vivantes de ces billets, VERROUILLÉES dans l'ordre de leur identifiant. */
  abstract listedForUpdate(ticketIds: readonly string[]): Promise<readonly ResaleListing[]>;

  abstract save(listing: ResaleListing): Promise<void>;

  /**
   * Ferme toutes les annonces vivantes d'une séance, ou de tout l'événement.
   * Une écriture nue, conditionnée à `listed` : fermer ne se refuse jamais, et
   * une annonce déjà tranchée n'est pas touchée.
   *
   * @returns combien ont été fermées.
   */
  abstract closeAll(scope: ListingsScope, at: Date): Promise<number>;
}

export interface ListingsScope {
  readonly legalEntityId: string;
  readonly eventId: string;
  /** `null` : toutes les séances de l'événement. */
  readonly sessionId: string | null;
}
