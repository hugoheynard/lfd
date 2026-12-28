import type { AnswerFolieEventAllergiesPayload } from "@lfd/folie-event-contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { SeatingGuestAnswers } from "../../../../seating/channels/guests/index.js";
import { BuyerVisits } from "./buyer-visits.js";
import { GuestLinks } from "./guest-links.js";

export class AnswerAllergiesCommand {
  constructor(
    readonly guestToken: string | null,
    readonly answer: AnswerFolieEventAllergiesPayload,
  ) {}
}

/** 🔴 Le convive déclare ses allergies, avec son accord ; remplace sa réponse précédente. */
@CommandHandler(AnswerAllergiesCommand)
export class AnswerAllergiesHandler implements ICommandHandler<AnswerAllergiesCommand, void> {
  constructor(
    private readonly links: GuestLinks,
    private readonly visits: BuyerVisits,
    private readonly answers: SeatingGuestAnswers,
  ) {}

  /** @throws {GuestLinkNotFoundError} */
  async execute({ guestToken, answer }: AnswerAllergiesCommand): Promise<void> {
    const ticket = (await this.links.livingTicketOf(guestToken)).snapshot();
    const { choices, note, consentVersion } = answer;
    await this.answers.record(await this.visits.visitOf(ticket), ticket.id, {
      answer: answer.answer,
      choices,
      note,
      consentVersion,
    });
  }
}
