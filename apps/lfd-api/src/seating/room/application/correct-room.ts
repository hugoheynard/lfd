import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { SEATING_FACTS } from "../../journal/seating-journal.js";
import type { RoomDrawing } from "../domain/entities/seating-room.js";
import { RoomDesk } from "./room-desk.js";

export class CorrectSeatingRoomCommand {
  constructor(
    readonly id: string,
    readonly drawing: RoomDrawing,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Enregistre le dessin entier ; identique, rien ne s'écrit. Aucun plan ouvert ne bouge. */
@CommandHandler(CorrectSeatingRoomCommand)
export class CorrectSeatingRoomHandler implements ICommandHandler<CorrectSeatingRoomCommand, void> {
  constructor(private readonly desk: RoomDesk) {}

  execute(command: CorrectSeatingRoomCommand): Promise<void> {
    return this.desk.change(command, SEATING_FACTS.roomCorrected, (room) =>
      room.correct(command.drawing, command.version),
    );
  }
}
