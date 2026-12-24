import type { LayOutSeatingSpacePayload } from "@lfd/backoffice-contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { IdGenerator } from "../../../platform/id/id-generator.js";
import type { SeatingSubject } from "../../channels/subjects/index.js";
import { SEATING_FACTS } from "../../journal/seating-journal.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import { seatCount } from "../../shared/domain/table-layout.js";
import type { SetupCopy } from "../domain/entities/plan-snapshot.js";
import { PlanDesk, type PlanTarget } from "./plan-desk.js";
import { RoomCopier } from "./room-copier.js";

export class LayOutSeatingSpaceCommand {
  constructor(
    readonly target: PlanTarget,
    readonly spaceNumber: number,
    readonly payload: LayOutSeatingSpacePayload,
  ) {}
}

/** Change la mise en place d'un espace où personne n'est assis. Déjà posée, rien ne s'écrit. */
@CommandHandler(LayOutSeatingSpaceCommand)
export class LayOutSeatingSpaceHandler implements ICommandHandler<LayOutSeatingSpaceCommand, void> {
  constructor(
    private readonly desk: PlanDesk,
    private readonly walls: SeatingWalls,
    private readonly rooms: RoomCopier,
    private readonly ids: IdGenerator,
  ) {}

  async execute({ target, spaceNumber, payload }: LayOutSeatingSpaceCommand): Promise<void> {
    const { setupId } = payload;
    const { subject } = await this.walls.subject(target.subject, target.staffUserId);
    const copy = await this.copyOf(setupId, subject);
    await this.desk.change(target, (plan) => {
      const laid = plan.layOut(spaceNumber, copy);
      return laid === null
        ? null
        : {
            type: SEATING_FACTS.spaceLaidOut,
            details: {
              roomId: laid.roomId,
              setupId,
              tableCount: laid.tables.length,
              seatCount: seatCount(laid.tables),
            },
          };
    });
  }

  private async copyOf(setupId: string | null, subject: SeatingSubject): Promise<SetupCopy> {
    if (setupId === null) {
      return { setup: null, tables: [] };
    }
    const { id, roomId, name, tables } = await this.rooms.copySetup(setupId, subject);
    return {
      setup: { id, roomId, name },
      tables: tables.map((table) => ({ ...table, id: this.ids.next() })),
    };
  }
}
