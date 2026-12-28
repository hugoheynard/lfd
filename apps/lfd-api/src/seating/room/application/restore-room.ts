import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { SEATING_FACTS } from "../../journal/seating-journal.js";
import { RoomDesk } from "./room-desk.js";

export class RestoreSeatingRoomCommand {
  constructor(
    readonly id: string,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Remet la salle au choix. Déjà fait, rien ne s'écrit. */
@CommandHandler(RestoreSeatingRoomCommand)
export class RestoreSeatingRoomHandler implements ICommandHandler<RestoreSeatingRoomCommand, void> {
  constructor(private readonly desk: RoomDesk) {}

  execute(command: RestoreSeatingRoomCommand): Promise<void> {
    return this.desk.change(command, SEATING_FACTS.roomRestored, (room) =>
      room.restoreToService(command.version),
    );
  }
}
