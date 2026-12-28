import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../platform/id/id-generator.js";
import { intentSubject } from "../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../platform/intent/once-per-intent.js";
import type { SeatingRef } from "../../channels/subjects/index.js";
import { SEATING_FACTS, SeatingJournal } from "../../journal/seating-journal.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import { SeatingRoom, type RoomDrawing } from "../domain/entities/seating-room.js";
import { SeatingRoomRepository } from "../domain/ports/seating-room.repository.js";
import { roomFact } from "./room-desk.js";

export class DrawSeatingRoomCommand {
  constructor(
    readonly place: SeatingRef,
    readonly drawing: RoomDrawing,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/** Dessine une salle dans un lieu que la personne gère. Le double clic n'en crée qu'une. */
@CommandHandler(DrawSeatingRoomCommand)
export class DrawSeatingRoomHandler implements ICommandHandler<DrawSeatingRoomCommand, string> {
  constructor(
    private readonly walls: SeatingWalls,
    private readonly rooms: SeatingRoomRepository,
    private readonly journal: SeatingJournal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
  ) {}

  async execute({ place, drawing, staffUserId, intentKey }: DrawSeatingRoomCommand) {
    await this.walls.assertPlace(place, staffUserId);
    return this.intents.runSealed(
      {
        actorId: staffUserId,
        key: intentKey,
        gesture: "seating.room.draw",
        subject: intentSubject("seating-room", place, drawing),
      },
      CREATED_ID_REPLAY,
      async (seal) => {
        const room = SeatingRoom.draw({ id: this.ids.next(), place }, drawing);
        await this.uow.run(async () => {
          const ticket = await this.journal.trace(roomFact(room, SEATING_FACTS.roomDrawn));
          await this.rooms.save(room, ticket);
          await seal(room.id);
        });
        return room.id;
      },
    );
  }
}
