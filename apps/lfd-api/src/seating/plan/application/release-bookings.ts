import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { SEATING_FACTS } from "../../journal/seating-journal.js";
import { PlanDesk, type PlanTarget } from "./plan-desk.js";

export class ReleaseSeatingBookingsCommand {
  constructor(
    readonly target: PlanTarget,
    readonly bookingRefs: readonly string[],
  ) {}
}

/** Rend les places de ces réservations et de leurs tablées verrouillées. Aucune place, rien ne s'écrit. */
@CommandHandler(ReleaseSeatingBookingsCommand)
export class ReleaseSeatingBookingsHandler implements ICommandHandler<
  ReleaseSeatingBookingsCommand,
  void
> {
  constructor(private readonly desk: PlanDesk) {}

  execute({ target, bookingRefs }: ReleaseSeatingBookingsCommand): Promise<void> {
    return this.desk.change(target, (plan) => {
      const released = plan.releaseBookings(bookingRefs);
      return released === null
        ? null
        : { type: SEATING_FACTS.bookingsReleased, details: { ...released } };
    });
  }
}
