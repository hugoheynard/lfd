import { Injectable } from "@nestjs/common";

import { OpenSessions, type ResaleSettings } from "../../../programme/channels/index.js";
import { ResaleListingRepository } from "../domain/ports/resale-listing.repository.js";
import { isResaleOver } from "../domain/resale-terms.js";

/**
 * **L'annonce d'un billet, pour les autres gestes sur ce billet**
 * (`plan-e6.md`, § 6.2) : le donner, en demander l'argent, l'annuler. Dans la
 * transaction de l'appelant, l'événement en partage et la commande déjà pris,
 * **avant la jauge et le billet**.
 */
@Injectable()
export class LiveListings {
  constructor(
    private readonly listings: ResaleListingRepository,
    private readonly sessions: OpenSessions,
  ) {}

  /**
   * Ce billet est-il en vente ? Une annonce dont l'heure est passée, que le
   * balayage n'a pas encore fermée, se ferme ici : elle ne retient plus rien.
   */
  async isForSale(
    ticket: { readonly id: string; readonly sessionId: string },
    settings: ResaleSettings,
    at: Date,
  ): Promise<boolean> {
    const [listing] = await this.listings.listedForUpdate([ticket.id]);
    if (listing === undefined) {
      return false;
    }
    const open = await this.sessions.of(ticket.sessionId);
    if (!isResaleOver(settings, open?.session.doorsAt ?? null, at)) {
      return true;
    }
    listing.close(at);
    await this.listings.save(listing);
    return false;
  }

  /** L'équipe annule ou rembourse ces billets : leurs annonces finissent là. */
  async close(ticketIds: readonly string[], at: Date): Promise<void> {
    for (const listing of await this.listings.listedForUpdate(ticketIds)) {
      if (listing.close(at)) {
        await this.listings.save(listing);
      }
    }
  }
}
