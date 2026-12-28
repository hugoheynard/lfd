import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { SEATING_FACTS } from "../../journal/seating-journal.js";
import { PlanDesk, type PlanTarget } from "./plan-desk.js";

export class DetachSeatingBookingCommand {
  constructor(
    readonly target: PlanTarget,
    readonly partyId: string,
    readonly bookingRef: string,
  ) {}
}

/** Sort une réservation de sa tablée ; personne ne change de place. Déjà sortie, rien ne s'écrit. */
@CommandHandler(DetachSeatingBookingCommand)
export class DetachSeatingBookingHandler implements ICommandHandler<
  DetachSeatingBookingCommand,
  void
> {
  constructor(private readonly desk: PlanDesk) {}

  execute({ target, partyId, bookingRef }: DetachSeatingBookingCommand): Promise<void> {
    return this.desk.change(target, (plan) =>
      plan.detachBooking(partyId, bookingRef)
        ? { type: SEATING_FACTS.bookingDetached, details: {} }
        : null,
    );
  }
}
