import type { MoveSeatingSpacePayload } from "@lfd/backoffice-contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { SEATING_FACTS } from "../../journal/seating-journal.js";
import { PlanDesk, type PlanTarget } from "./plan-desk.js";

export class MoveSeatingSpaceCommand {
  constructor(
    readonly target: PlanTarget,
    readonly spaceNumber: number,
    readonly to: MoveSeatingSpacePayload,
  ) {}
}

/** Déplace un espace du plan, avec ses tables et ceux qui y sont assis. */
@CommandHandler(MoveSeatingSpaceCommand)
export class MoveSeatingSpaceHandler implements ICommandHandler<MoveSeatingSpaceCommand, void> {
  constructor(private readonly desk: PlanDesk) {}

  execute({ target, spaceNumber, to }: MoveSeatingSpaceCommand): Promise<void> {
    return this.desk.change(target, (plan) =>
      plan.moveSpace(spaceNumber, to)
        ? { type: SEATING_FACTS.spaceMoved, details: { spaceNumber } }
        : null,
    );
  }
}
