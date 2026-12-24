import type { AddSeatingSpacePayload } from "@lfd/backoffice-contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { IdGenerator } from "../../../platform/id/id-generator.js";
import { intentSubject } from "../../../platform/intent/intent-subject.js";
import { NOTHING_TO_REPLAY, OncePerIntent } from "../../../platform/intent/once-per-intent.js";
import { SEATING_FACTS } from "../../journal/seating-journal.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import { seatCount } from "../../shared/domain/table-layout.js";
import { PlanDesk, type PlanTarget } from "./plan-desk.js";
import { RoomCopier } from "./room-copier.js";

export class AddSeatingSpaceCommand {
  constructor(
    readonly target: PlanTarget,
    readonly payload: AddSeatingSpacePayload,
    readonly intentKey: string,
  ) {}
}

/** Pose la copie d'un autre espace du lieu, avec la mise en place choisie. Le double clic n'en pose qu'une. */
@CommandHandler(AddSeatingSpaceCommand)
export class AddSeatingSpaceHandler implements ICommandHandler<AddSeatingSpaceCommand, void> {
  constructor(
    private readonly desk: PlanDesk,
    private readonly walls: SeatingWalls,
    private readonly rooms: RoomCopier,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
  ) {}

  execute({ target, payload, intentKey }: AddSeatingSpaceCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: target.staffUserId,
        key: intentKey,
        gesture: "seating.plan.add_space",
        subject: intentSubject("seating-plan-space", target.subject, payload),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.add(target, payload, seal),
    );
  }

  private async add(
    target: PlanTarget,
    { roomId, setupId, xCm, yCm }: AddSeatingSpacePayload,
    seal: () => Promise<void>,
  ): Promise<void> {
    const { subject } = await this.walls.subject(target.subject, target.staffUserId);
    const { space, tables } = await this.rooms.copy(roomId, setupId, subject);
    await this.desk.change(
      target,
      (plan) => {
        const added = plan.addSpace(
          { ...space, xCm, yCm },
          tables.map((table) => ({ ...table, id: this.ids.next() })),
        );
        return {
          type: SEATING_FACTS.spaceAdded,
          details: {
            roomId,
            setupId,
            tableCount: added.tables.length,
            seatCount: seatCount(added.tables),
          },
        };
      },
      seal,
    );
  }
}
