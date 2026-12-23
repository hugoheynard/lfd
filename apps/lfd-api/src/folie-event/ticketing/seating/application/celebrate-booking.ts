import type { CelebrateFolieEventPayload } from "@lfd/folie-event-contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { SeatingCelebrations } from "../../../../seating/channels/guests/index.js";
import { BuyerVisits } from "./buyer-visits.js";

export class CelebrateBookingCommand {
  constructor(
    readonly accessToken: string | null,
    readonly celebration: CelebrateFolieEventPayload,
  ) {}
}

/** L'acheteur dit ce que sa réservation fête ; remplace ce qui était noté. */
@CommandHandler(CelebrateBookingCommand)
export class CelebrateBookingHandler implements ICommandHandler<CelebrateBookingCommand, void> {
  constructor(
    private readonly buyers: BuyerVisits,
    private readonly celebrations: SeatingCelebrations,
  ) {}

  async execute({ accessToken, celebration }: CelebrateBookingCommand): Promise<void> {
    const { visit, bookingRef } = await this.buyers.of(accessToken);
    const { kind, note, ticketId, surprise } = celebration;
    await this.celebrations.record(visit, bookingRef, { kind, note, guestRef: ticketId, surprise });
  }
}
