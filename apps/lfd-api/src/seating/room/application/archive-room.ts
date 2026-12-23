import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../platform/time/clock.js";
import { SEATING_FACTS } from "../../journal/seating-journal.js";
import { RoomDesk } from "./room-desk.js";

export class ArchiveSeatingRoomCommand {
  constructor(
    readonly id: string,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Retire la salle du choix, sans rien effacer. Déjà fait, rien ne s'écrit. */
@CommandHandler(ArchiveSeatingRoomCommand)
export class ArchiveSeatingRoomHandler implements ICommandHandler<ArchiveSeatingRoomCommand, void> {
  constructor(
    private readonly desk: RoomDesk,
    private readonly clock: Clock,
  ) {}

  execute(command: ArchiveSeatingRoomCommand): Promise<void> {
    return this.desk.change(command, SEATING_FACTS.roomArchived, (room) =>
      room.archive(this.clock.now(), command.version),
    );
  }
}
