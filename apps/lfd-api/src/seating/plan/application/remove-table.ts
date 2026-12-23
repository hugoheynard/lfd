import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { SEATING_FACTS } from "../../journal/seating-journal.js";
import { PlanDesk, type PlanTarget } from "./plan-desk.js";

export class RemoveSeatingTableCommand {
  constructor(
    readonly target: PlanTarget,
    readonly tableId: string,
  ) {}
}

/** Retire une table vide du plan. */
@CommandHandler(RemoveSeatingTableCommand)
export class RemoveSeatingTableHandler implements ICommandHandler<RemoveSeatingTableCommand, void> {
  constructor(private readonly desk: PlanDesk) {}

  execute({ target, tableId }: RemoveSeatingTableCommand): Promise<void> {
    return this.desk.change(target, (plan) => {
      const { number, seats } = plan.removeTable(tableId);
      return {
        type: SEATING_FACTS.tableRemoved,
        details: { tableNumber: number, seatCount: seats },
      };
    });
  }
}
