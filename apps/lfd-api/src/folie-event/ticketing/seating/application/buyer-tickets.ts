import { Injectable } from "@nestjs/common";

import { GuestDesk, type GuestFact } from "../../shared/application/guest-desk.js";
import { changeAttendee } from "../../tickets/application/attendee-changes.js";
import { TicketRepository } from "../../tickets/domain/ports/ticket.repository.js";
import { TicketMovedOnlineError, TicketNotFoundError } from "../../tickets/domain/ticket-errors.js";
import { isHeldBy } from "../../tickets/domain/ticket-holder.js";
import type { Ticket } from "../../tickets/domain/ticket.js";
import { BuyerVisits } from "./buyer-visits.js";
import { OnlineChanges } from "./online-changes.js";

/** Ce que l'acheteur change sur UN de ses billets : à lui, à temps, puis l'écriture et sa trace. */
@Injectable()
export class BuyerTickets {
  constructor(
    private readonly buyers: BuyerVisits,
    private readonly online: OnlineChanges,
    private readonly tickets: TicketRepository,
    private readonly desk: GuestDesk,
  ) {}

  /**
   * @param change `false` : rien ne change, rien ne s'écrit.
   * @throws {TicketNotFoundError} le jeton n'ouvre pas ce billet.
   * @throws {OnlineTicketChangesClosedError}
   * @throws {TicketNotAttributableError} le billet est annulé ou entré.
   * @throws {TicketMovedOnlineError} le billet a changé pendant le geste.
   */
  async change(
    accessToken: string | null,
    ticketId: string,
    change: (ticket: Ticket) => boolean,
    factOf: (ticket: Ticket) => GuestFact,
  ): Promise<void> {
    const holder = this.buyers.holderOf(accessToken);
    const load = async (): Promise<Ticket | null> => {
      const ticket = await this.tickets.load(ticketId);
      return ticket !== null && isHeldBy(ticket.snapshot(), holder) ? ticket : null;
    };
    const seen = await load();
    if (seen === null) {
      throw new TicketNotFoundError();
    }
    await this.online.assertOpen(await this.buyers.visitOf(seen.snapshot()));
    await this.desk.write(async () => {
      const written = await changeAttendee(this.tickets, {
        load,
        change,
        missing: () => new TicketNotFoundError(),
        moved: () => new TicketMovedOnlineError(),
      });
      return written === null ? null : factOf(written);
    });
  }
}
