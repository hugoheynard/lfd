import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { SEATING_FACTS } from "../../journal/seating-journal.js";
import type { TableLayout } from "../../shared/domain/table-layout.js";
import { PlanDesk, type PlanTarget } from "./plan-desk.js";

export class ChangeSeatingTableCommand {
  constructor(
    readonly target: PlanTarget,
    readonly tableId: string,
    readonly layout: TableLayout,
  ) {}
}

/** Déplace, agrandit ou renumérote une table. Identique, rien ne s'écrit. */
@CommandHandler(ChangeSeatingTableCommand)
export class ChangeSeatingTableHandler implements ICommandHandler<ChangeSeatingTableCommand, void> {
  constructor(private readonly desk: PlanDesk) {}

  execute({ target, tableId, layout }: ChangeSeatingTableCommand): Promise<void> {
    return this.desk.change(target, (plan) =>
      plan.changeTable(tableId, layout)
        ? {
            type: SEATING_FACTS.tableChanged,
            details: { tableNumber: layout.number, seatCount: layout.seats },
          }
        : null,
    );
  }
}
