import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { SEATING_FACTS } from "../../journal/seating-journal.js";
import { seatCount } from "../../shared/domain/table-layout.js";
import { PlanDesk, type PlanTarget } from "./plan-desk.js";

export class RemoveSeatingSpaceCommand {
  constructor(
    readonly target: PlanTarget,
    readonly spaceNumber: number,
  ) {}
}

/** Retire un espace où personne n'est assis, avec ses tables. */
@CommandHandler(RemoveSeatingSpaceCommand)
export class RemoveSeatingSpaceHandler implements ICommandHandler<RemoveSeatingSpaceCommand, void> {
  constructor(private readonly desk: PlanDesk) {}

  execute({ target, spaceNumber }: RemoveSeatingSpaceCommand): Promise<void> {
    return this.desk.change(target, (plan) => {
      const { roomId, tables } = plan.removeSpace(spaceNumber);
      return {
        type: SEATING_FACTS.spaceRemoved,
        details: { roomId, tableCount: tables.length, seatCount: seatCount(tables) },
      };
    });
  }
}
