import type { FolieEventGuestPageView } from "@lfd/folie-event-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { SeatingTableReader } from "../../../../seating/channels/guests/index.js";
import { BuyerVisits } from "./buyer-visits.js";
import { GuestLinks } from "./guest-links.js";
import { OnlineChanges } from "./online-changes.js";

export class GetGuestPageQuery {
  constructor(readonly guestToken: string | null) {}
}

/**
 * Ce qu'ouvre le lien d'un convive. 🔴 Ni QR, ni commande, ni tablée, ni
 * célébration (ce pourrait être sa surprise), ni ce qu'il a répondu : son lien
 * a pu passer par d'autres mains.
 */
@QueryHandler(GetGuestPageQuery)
export class GetGuestPageHandler implements IQueryHandler<
  GetGuestPageQuery,
  FolieEventGuestPageView
> {
  constructor(
    private readonly links: GuestLinks,
    private readonly visits: BuyerVisits,
    private readonly table: SeatingTableReader,
    private readonly online: OnlineChanges,
  ) {}

  /** @throws {GuestLinkNotFoundError} */
  async execute({ guestToken }: GetGuestPageQuery): Promise<FolieEventGuestPageView> {
    const ticket = (await this.links.livingTicketOf(guestToken)).snapshot();
    const visit = await this.visits.visitOf(ticket);
    const seat = await this.table.ofGuest(visit, ticket.id);
    const { open, closesAt } = seat ?? (await this.online.windowOf(visit));
    return {
      eventTitle: ticket.print.eventTitle,
      startsAt: visit.startsAt.toISOString(),
      venueName: ticket.print.venueName,
      name: ticket.attendeeName,
      open,
      closesAt: closesAt.toISOString(),
      answeredAt: seat?.answeredAt?.toISOString() ?? null,
      allergyOptions: seat?.allergyOptions ?? null,
    };
  }
}
