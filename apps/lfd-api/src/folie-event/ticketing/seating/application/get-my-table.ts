import type { FolieEventTableView } from "@lfd/folie-event-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { SeatingTableReader } from "../../../../seating/channels/guests/index.js";
import { NoTableForTicketsError } from "../../tickets/domain/ticket-errors.js";
import { BuyerVisits } from "./buyer-visits.js";

export class GetMyTableQuery {
  constructor(readonly accessToken: string | null) {}
}

/** Ce que l'acheteur peut préparer pour sa table : le code, ses convives, sa célébration. */
@QueryHandler(GetMyTableQuery)
export class GetMyTableHandler implements IQueryHandler<GetMyTableQuery, FolieEventTableView> {
  constructor(
    private readonly buyers: BuyerVisits,
    private readonly table: SeatingTableReader,
  ) {}

  /**
   * @throws {TicketNotFoundError}
   * @throws {NoTableForTicketsError}
   */
  async execute({ accessToken }: GetMyTableQuery): Promise<FolieEventTableView> {
    const { visit, bookingRef } = await this.buyers.of(accessToken);
    const found = await this.table.ofBooking(visit, bookingRef);
    if (found === null) {
      throw new NoTableForTicketsError();
    }
    const { open, closesAt, servesMeal, answersOpen, code, partySize, request } = found;
    const { guests, celebration } = found;
    return {
      open,
      closesAt: closesAt.toISOString(),
      servesMeal,
      answersOpen,
      code,
      partySize,
      request,
      guests: guests.map(({ ref, name, answered }) => ({ ticketId: ref, name, answered })),
      celebration:
        celebration === null
          ? null
          : {
              kind: celebration.kind,
              note: celebration.note,
              ticketId: celebration.guestRef,
              surprise: celebration.surprise,
            },
    };
  }
}
