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

  /** Ces annonces, vivantes ou non, verrouillées dans l'ordre de leur identifiant. */
  abstract loadForUpdate(listingIds: readonly string[]): Promise<readonly ResaleListing[]>;

  /**
   * Prend jusqu'à `count` de ces annonces, encore vivantes et que personne ne
   * tient, les plus anciennes d'abord. Une annonce qu'un autre acheteur est en
   * train de prendre se saute (`SKIP LOCKED`) : deux acheteurs ne s'attendent pas.
   */
  abstract takeFree(
    listingIds: readonly string[],
    count: number,
  ): Promise<readonly ResaleListing[]>;

  /**
   * Parmi ces annonces, celles qu'une garde vivante tient, et jusqu'à quand au
   * plus. À lire APRÈS les avoir verrouillées : la garde s'écrit sous ce verrou.
   */
  abstract heldUntil(listingIds: readonly string[]): Promise<ReadonlyMap<string, Date>>;

  /** Les annonces vivantes d'une séance, verrouillées dans l'ordre de leur identifiant. */
  abstract listedOfSession(scope: SessionListings): Promise<readonly ResaleListing[]>;

  abstract save(listing: ResaleListing): Promise<void>;

  /**
   * Ferme toutes les annonces vivantes d'une séance, ou de tout l'événement,
   * tenues comprises : la soirée est annulée ou reportée, l'événement en exclusif.
   * Une écriture nue, conditionnée à `listed` : fermer ne se refuse jamais, et
   * une annonce déjà tranchée n'est pas touchée.
   *
   * @returns combien ont été fermées.
   */
  abstract closeAll(scope: ListingsScope, at: Date): Promise<number>;
}

/** Une séance, sous sa société. */
export interface SessionListings {
  readonly legalEntityId: string;
  readonly sessionId: string;
}

export interface ListingsScope {
  readonly legalEntityId: string;
  readonly eventId: string;
  /** `null` : toutes les séances de l'événement. */
  readonly sessionId: string | null;
}
