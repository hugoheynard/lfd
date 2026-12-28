import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { SeatingCelebrations } from "../../../../seating/channels/guests/index.js";
import { BuyerVisits } from "./buyer-visits.js";

export class EraseBookingCelebrationCommand {
  constructor(readonly accessToken: string | null) {}
}

/** L'acheteur ne fête plus rien. Déjà effacée, rien ne s'écrit. */
@CommandHandler(EraseBookingCelebrationCommand)
export class EraseBookingCelebrationHandler implements ICommandHandler<
  EraseBookingCelebrationCommand,
  void
> {
  constructor(
    private readonly buyers: BuyerVisits,
    private readonly celebrations: SeatingCelebrations,
  ) {}

  async execute({ accessToken }: EraseBookingCelebrationCommand): Promise<void> {
    const { visit, bookingRef } = await this.buyers.of(accessToken);
    await this.celebrations.erase(visit, bookingRef);
  }
}
