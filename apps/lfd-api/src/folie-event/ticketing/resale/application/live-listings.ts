import { Injectable } from "@nestjs/common";

import {
  isResaleOver,
  OpenSessions,
  type ResaleSettings,
} from "../../../programme/channels/index.js";
import { ResaleListingRepository } from "../domain/ports/resale-listing.repository.js";
import { TicketBeingBoughtError, TicketForSaleError } from "../domain/resale-errors.js";
import type { ResaleListing } from "../domain/resale-listing.js";

/**
 * **L'annonce d'un billet, pour les autres gestes sur ce billet**
 * (`plan-e6.md`, § 6.2) : le donner, en demander l'argent, le retirer de la
 * vente, l'annuler. Dans la transaction de l'appelant, l'événement en partage et
 * la commande déjà pris, **avant la jauge et le billet**.
 *
 * Une annonce qu'un acheteur tient ne finit jamais sous lui : le geste est
 * refusé, avec l'heure où réessayer.
 */
@Injectable()
export class LiveListings {
  constructor(
    private readonly listings: ResaleListingRepository,
    private readonly sessions: OpenSessions,
  ) {}

  /**
   * Refuse un geste sur un billet en vente. Une annonce dont l'heure est passée,
   * que le balayage n'a pas encore fermée, se ferme ici : elle ne retient plus rien.
   *
   * @throws {TicketBeingBoughtError} un acheteur le tient.
   * @throws {TicketForSaleError} il est en vente : le retirer d'abord.
   */
  async refuseIfForSale(
    ticket: { readonly id: string; readonly sessionId: string },
    settings: ResaleSettings,
    at: Date,
  ): Promise<void> {
    const listing = await this.freeListingOf(ticket.id, at);
    if (listing === null) {
      return;
    }
    const open = await this.sessions.of(ticket.sessionId);
    if (!isResaleOver(settings, open?.session.doorsAt ?? null, at)) {
      throw new TicketForSaleError();
    }
    listing.close(at);
    await this.listings.save(listing);
  }

  /**
   * L'annonce vivante de ce billet, verrouillée ; `null` : aucune.
   *
   * @throws {TicketBeingBoughtError} un acheteur la tient.
   */
  async freeListingOf(ticketId: string, at: Date): Promise<ResaleListing | null> {
    return (await this.freeListingsOf([ticketId], at))[0] ?? null;
  }

  /**
   * L'équipe annule ou rembourse ces billets : leurs annonces finissent là.
   *
   * @throws {TicketBeingBoughtError} un acheteur tient l'un d'eux.
   */
  async close(ticketIds: readonly string[], at: Date): Promise<void> {
    for (const listing of await this.freeListingsOf(ticketIds, at)) {
      if (listing.close(at)) {
        await this.listings.save(listing);
      }
    }
  }

  private async freeListingsOf(
    ticketIds: readonly string[],
    at: Date,
  ): Promise<readonly ResaleListing[]> {
    const live = await this.listings.listedForUpdate(ticketIds);
    const held = await this.listings.heldUntil(live.map(({ id }) => id));
    const [until] = [...held.values()].sort((a, b) => b.getTime() - a.getTime());
    if (until !== undefined) {
      throw new TicketBeingBoughtError(until, at);
    }
    return live;
  }
}
