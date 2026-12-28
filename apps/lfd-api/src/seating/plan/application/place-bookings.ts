import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { SEATING_FACTS } from "../../journal/seating-journal.js";
import { PlanDesk, type PlanTarget } from "./plan-desk.js";

export class PlaceSeatingBookingsCommand {
  constructor(
    readonly target: PlanTarget,
    readonly bookingRefs: readonly string[],
    readonly tableIds: readonly string[],
    readonly sectionNumber: number | null,
  ) {}
}

/** Assoit des réservations et leurs tablées verrouillées sur ces tables, toutes ou aucune. */
@CommandHandler(PlaceSeatingBookingsCommand)
export class PlaceSeatingBookingsHandler implements ICommandHandler<
  PlaceSeatingBookingsCommand,
  void
> {
  constructor(private readonly desk: PlanDesk) {}

  execute({
    target,
    bookingRefs,
    tableIds,
    sectionNumber,
  }: PlaceSeatingBookingsCommand): Promise<void> {
    return this.desk.change(target, (plan) => {
      const placement = plan.placeBookings(bookingRefs, tableIds, sectionNumber);
      return placement === null
        ? null
        : { type: SEATING_FACTS.bookingsPlaced, details: { ...placement } };
    });
  }
}
