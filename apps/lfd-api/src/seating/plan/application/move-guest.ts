import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { SEATING_FACTS } from "../../journal/seating-journal.js";
import { PlanDesk, type PlanTarget } from "./plan-desk.js";

export class MoveSeatingGuestCommand {
  constructor(
    readonly target: PlanTarget,
    readonly guestRef: string,
    readonly tableId: string,
    /** `null` : la première place libre. */
    readonly seatNumber: number | null,
  ) {}
}

/** Déplace un seul convive, d'une chaise à l'autre. Déjà là, rien ne s'écrit. */
@CommandHandler(MoveSeatingGuestCommand)
export class MoveSeatingGuestHandler implements ICommandHandler<MoveSeatingGuestCommand, void> {
  constructor(private readonly desk: PlanDesk) {}

  execute({ target, guestRef, tableId, seatNumber }: MoveSeatingGuestCommand): Promise<void> {
    return this.desk.change(target, (plan) => {
      const moved = plan.moveGuest(guestRef, tableId, seatNumber);
      return moved === null ? null : { type: SEATING_FACTS.guestMoved, details: { ...moved } };
    });
  }
}
