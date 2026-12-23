import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { SeatingGuestAnswers } from "../../../../seating/channels/guests/index.js";
import { GuestLinkNotFoundError } from "../../tickets/domain/ticket-errors.js";
import { TicketReplacements } from "../domain/ports/ticket-replacements.js";
import { seatingSubjectOf } from "../domain/seating-subject.js";
import { GuestLinks } from "./guest-links.js";

export class EraseMyAllergiesCommand {
  constructor(readonly guestToken: string | null) {}
}

/**
 * Le convive retire son accord. Ni la date limite, ni un billet annulé ne le
 * retiennent. D'un report, sa réponse attend encore sous l'ancien billet tant que
 * l'équipe n'a pas repris le plan : elle s'efface aussi là.
 */
@CommandHandler(EraseMyAllergiesCommand)
export class EraseMyAllergiesHandler implements ICommandHandler<EraseMyAllergiesCommand, void> {
  constructor(
    private readonly links: GuestLinks,
    private readonly replacements: TicketReplacements,
    private readonly answers: SeatingGuestAnswers,
  ) {}

  /** @throws {GuestLinkNotFoundError} */
  async execute({ guestToken }: EraseMyAllergiesCommand): Promise<void> {
    const ticket = await this.links.ticketOf(guestToken);
    if (ticket === null) {
      throw new GuestLinkNotFoundError();
    }
    const own = { ticketId: ticket.id, sessionId: ticket.sessionId };
    for (const { ticketId, sessionId } of [own, ...(await this.replacements.behind(ticket.id))]) {
      await this.answers.erase(seatingSubjectOf(sessionId), ticketId);
    }
  }
}
