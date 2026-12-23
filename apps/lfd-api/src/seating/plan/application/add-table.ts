import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { IdGenerator } from "../../../platform/id/id-generator.js";
import { intentSubject } from "../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../platform/intent/once-per-intent.js";
import { SEATING_FACTS } from "../../journal/seating-journal.js";
import type { TableLayout } from "../../shared/domain/table-layout.js";
import { PlanDesk, type PlanTarget } from "./plan-desk.js";

export class AddSeatingTableCommand {
  constructor(
    readonly target: PlanTarget,
    readonly layout: TableLayout,
    readonly intentKey: string,
  ) {}
}

/** Pose une table dans le plan. Le double clic n'en pose qu'une. */
@CommandHandler(AddSeatingTableCommand)
export class AddSeatingTableHandler implements ICommandHandler<AddSeatingTableCommand, string> {
  constructor(
    private readonly desk: PlanDesk,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
  ) {}

  execute({ target, layout, intentKey }: AddSeatingTableCommand): Promise<string> {
    const { subject, staffUserId } = target;
    return this.intents.runSealed(
      {
        actorId: staffUserId,
        key: intentKey,
        gesture: "seating.plan.add_table",
        subject: intentSubject("seating-plan-table", subject, layout),
      },
      CREATED_ID_REPLAY,
      async (seal) => {
        const id = this.ids.next();
        await this.desk.change(
          target,
          (plan) => {
            plan.addTable(id, layout);
            return {
              type: SEATING_FACTS.tableAdded,
              details: { tableNumber: layout.number, seatCount: layout.seats },
            };
          },
          () => seal(id),
        );
        return id;
      },
    );
  }
}
