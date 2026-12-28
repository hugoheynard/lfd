import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { GuestDesk } from "../../shared/application/guest-desk.js";
import { attributedFact, changeAttendee } from "../../tickets/application/attendee-changes.js";
import { TicketRepository } from "../../tickets/domain/ports/ticket.repository.js";
import { TicketAttendee } from "../../tickets/domain/ticket-attendee.js";
import {
  GuestLinkNotFoundError,
  TicketMovedOnlineError,
} from "../../tickets/domain/ticket-errors.js";
import { BuyerVisits } from "./buyer-visits.js";
import { GuestLinks } from "./guest-links.js";
import { OnlineChanges } from "./online-changes.js";

export class NameMyselfCommand {
  constructor(
    readonly guestToken: string | null,
    readonly name: string,
  ) {}
}

/** Le convive écrit ou corrige son nom : la même personne, sa réponse et son lien restent. */
@CommandHandler(NameMyselfCommand)
export class NameMyselfHandler implements ICommandHandler<NameMyselfCommand, void> {
  constructor(
    private readonly links: GuestLinks,
    private readonly visits: BuyerVisits,
    private readonly online: OnlineChanges,
    private readonly tickets: TicketRepository,
    private readonly desk: GuestDesk,
  ) {}

  /**
   * @throws {GuestLinkNotFoundError}
   * @throws {OnlineTicketChangesClosedError}
   * @throws {InvalidTicketError} un nom vide ou trop long.
   * @throws {TicketNotAttributableError} le billet est entré.
   */
  async execute({ guestToken, name }: NameMyselfCommand): Promise<void> {
    const ticket = await this.links.livingTicketOf(guestToken);
    await this.online.assertOpen(await this.visits.visitOf(ticket.snapshot()));
    const person = TicketAttendee.of({ name, email: null });
    await this.desk.write(async () => {
      const written = await changeAttendee(this.tickets, {
        // Relu par le lien : refait pendant le geste, il ne s'ouvre plus.
        load: () => this.links.ticketOf(guestToken),
        change: (found) => found.nameItself(person),
        missing: () => new GuestLinkNotFoundError(),
        moved: () => new TicketMovedOnlineError(),
      });
      return written === null ? null : attributedFact(written);
    });
  }
}
