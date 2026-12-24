import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../platform/id/id-generator.js";
import { intentSubject } from "../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../platform/intent/once-per-intent.js";
import { SEATING_FACTS, SeatingJournal } from "../../journal/seating-journal.js";
import { SeatingRoomNotFoundError } from "../../room/domain/errors/room-errors.js";
import { SeatingRoomReader } from "../../room/domain/ports/seating-room.reader.js";
import { SeatingRoomRepository } from "../../room/domain/ports/seating-room.repository.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import { SeatingSetup, type SetupDrawing } from "../domain/entities/seating-setup.js";
import { SeatingSetupReader } from "../domain/ports/seating-setup.reader.js";
import { SeatingSetupRepository } from "../domain/ports/seating-setup.repository.js";
import { setupFact } from "./setup-desk.js";

export class DrawSeatingSetupCommand {
  constructor(
    readonly roomId: string,
    readonly drawing: SetupDrawing,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/** Dessine une mise en place dans un espace. Le double clic n'en crée qu'une. */
@CommandHandler(DrawSeatingSetupCommand)
export class DrawSeatingSetupHandler implements ICommandHandler<DrawSeatingSetupCommand, string> {
  constructor(
    private readonly walls: SeatingWalls,
    private readonly seen: SeatingRoomReader,
    private readonly rooms: SeatingRoomRepository,
    private readonly setups: SeatingSetupRepository,
    private readonly reader: SeatingSetupReader,
    private readonly journal: SeatingJournal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
  ) {}

  /** @throws {SeatingRoomNotFoundError} inconnu, ou d'un lieu hors du mur. */
  async execute({ roomId, drawing, staffUserId, intentKey }: DrawSeatingSetupCommand) {
    const room = await this.seen.one(roomId);
    if (room === null || !(await this.walls.managesPlace(room.place, staffUserId))) {
      throw new SeatingRoomNotFoundError();
    }
    return this.intents.runSealed(
      {
        actorId: staffUserId,
        key: intentKey,
        gesture: "seating.setup.draw",
        subject: intentSubject("seating-setup", roomId, drawing),
      },
      CREATED_ID_REPLAY,
      (seal) => this.uow.run(() => this.draw(roomId, drawing, seal)),
    );
  }

  /** L'espace verrouillé : ni son sol ni les noms pris ne changent avant l'écriture. */
  private async draw(
    roomId: string,
    drawing: SetupDrawing,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const room = await this.rooms.load(roomId);
    if (room === null) {
      throw new SeatingRoomNotFoundError();
    }
    const inService = await this.reader.inServiceOf([roomId]);
    const setup = SeatingSetup.draw(this.ids.next(), drawing, { room, inService });
    const ticket = await this.journal.trace(setupFact(setup, room.place, SEATING_FACTS.setupDrawn));
    await this.setups.save(setup, ticket);
    await seal(setup.id);
    return setup.id;
  }
}
