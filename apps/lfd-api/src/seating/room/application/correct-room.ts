import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { SEATING_FACTS } from "../../journal/seating-journal.js";
import { SeatingSetupReader } from "../../setup/domain/ports/seating-setup.reader.js";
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

/**
 * Enregistre le dessin entier ; identique, rien ne s'écrit. Aucun plan ouvert ne bouge.
 * Une mise en place ne s'écrit qu'une fois son espace verrouillé : celles lues ici sont à jour.
 */
@CommandHandler(CorrectSeatingRoomCommand)
export class CorrectSeatingRoomHandler implements ICommandHandler<CorrectSeatingRoomCommand, void> {
  constructor(
    private readonly desk: RoomDesk,
    private readonly setups: SeatingSetupReader,
  ) {}

  execute(command: CorrectSeatingRoomCommand): Promise<void> {
    return this.desk.change(command, SEATING_FACTS.roomCorrected, async (room) =>
      room.correct(command.drawing, command.version, await this.setups.inServiceOf([room.id])),
    );
  }
}
