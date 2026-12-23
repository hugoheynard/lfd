import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import type { PlanTarget } from "../../plan/application/plan-desk.js";
import {
  BookingCelebration,
  type CelebrationDetails,
} from "../domain/entities/booking-celebration.js";
import { ServiceDesk } from "./service-desk.js";

export class RecordCelebrationCommand {
  constructor(
    readonly target: PlanTarget,
    readonly bookingRef: string,
    readonly details: CelebrationDetails,
  ) {}
}

/** Ce qu'une réservation à table fête ; remplace ce qui était noté. La même ne s'écrit pas. */
@CommandHandler(RecordCelebrationCommand)
export class RecordCelebrationHandler implements ICommandHandler<RecordCelebrationCommand, void> {
  constructor(private readonly desk: ServiceDesk) {}

  /** @throws {BookingNotSeatedHereError} elle est annulée, ou aucun de ses billets n'est à table. */
  execute({ target, bookingRef, details }: RecordCelebrationCommand): Promise<void> {
    return this.desk.keepCelebration(target, bookingRef, (plan) =>
      BookingCelebration.record(
        target.subject,
        { ref: bookingRef, guests: plan.roster.guestsOf([bookingRef]) },
        details,
      ),
    );
  }
}
