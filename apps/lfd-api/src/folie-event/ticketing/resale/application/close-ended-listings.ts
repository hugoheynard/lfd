import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { EventLocks, isResaleOver, OpenSessions } from "../../../programme/channels/index.js";
import {
  ResaleListingReader,
  type SessionWithListings,
} from "../domain/ports/resale-listing.reader.js";
import { ResaleListingRepository } from "../domain/ports/resale-listing.repository.js";

export class CloseEndedListingsCommand {}

/**
 * **Fermer les annonces dont l'heure est passée** (`plan-e6.md`, § 6.2) : la
 * revente fermée, par l'horloge ou par l'équipe, le billet n'est plus en vente
 * et reste à son vendeur — sauf celui qu'un acheteur tient : son paiement finit
 * avant les portes. Un rangement : chaque geste juge l'heure lui-même.
 * Appelé par le balayage horaire des rappels ; rejoué, il ne trouve plus rien.
 *
 * @sans-journal Une fermeture d'office, sans auteur : le nombre est dans le rapport.
 */
@CommandHandler(CloseEndedListingsCommand)
export class CloseEndedListingsHandler implements ICommandHandler<
  CloseEndedListingsCommand,
  number
> {
  constructor(
    private readonly reader: ResaleListingReader,
    private readonly listings: ResaleListingRepository,
    private readonly events: EventLocks,
    private readonly sessions: OpenSessions,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<number> {
    const at = this.clock.now();
    let closed = 0;
    for (const session of await this.reader.sessionsWithListings()) {
      closed += await this.unitOfWork.run(() => this.closeIfOver(session, at));
    }
    return closed;
  }

  private async closeIfOver(scope: SessionWithListings, at: Date): Promise<number> {
    const event = await this.events.share(scope.eventId);
    const open = await this.sessions.of(scope.sessionId);
    if (event !== null && !isResaleOver(event.resale, open?.session.doorsAt ?? null, at)) {
      return 0;
    }
    const live = await this.listings.listedOfSession(scope);
    const held = await this.listings.heldUntil(live.map(({ id }) => id));
    const ended = live.filter((listing) => !held.has(listing.id) && listing.close(at));
    for (const listing of ended) {
      await this.listings.save(listing);
    }
    return ended.length;
  }
}
