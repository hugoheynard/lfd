import type { NameFolieEventGuestPayload } from "@lfd/folie-event-contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { attributedFact } from "../../tickets/application/attendee-changes.js";
import { TicketAttendee } from "../../tickets/domain/ticket-attendee.js";
import { BuyerTickets } from "./buyer-tickets.js";

export class NameGuestCommand {
  constructor(
    readonly accessToken: string | null,
    readonly ticketId: string,
    readonly guest: NameFolieEventGuestPayload,
  ) {}
}

/** L'acheteur dit qui vient avec un de ses billets, corrige un nom, ou le retire. */
@CommandHandler(NameGuestCommand)
export class NameGuestHandler implements ICommandHandler<NameGuestCommand, void> {
  constructor(private readonly tickets: BuyerTickets) {}

  /** @throws {InvalidTicketError} un nom ou une adresse qui ne se lisent pas. */
  async execute({ accessToken, ticketId, guest }: NameGuestCommand): Promise<void> {
    const { name, email, samePerson } = guest;
    await this.tickets.change(
      accessToken,
      ticketId,
      (ticket) => {
        // Sa vue ne montre pas l'adresse déjà donnée : corriger un nom ne l'efface pas.
        const kept = samePerson ? ticket.snapshot().attendeeEmail : null;
        const person = name === null ? null : TicketAttendee.of({ name, email: email ?? kept });
        return ticket.attributeTo(person, samePerson);
      },
      attributedFact,
    );
  }
}
