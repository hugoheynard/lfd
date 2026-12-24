import type { SeatingRoomView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { SeatingSetupReader } from "../../setup/domain/ports/seating-setup.reader.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import { SeatingRoomNotFoundError } from "../domain/errors/room-errors.js";
import { SeatingRoomReader } from "../domain/ports/seating-room.reader.js";
import { roomView } from "./room-view.js";

export class GetSeatingRoomQuery {
  constructor(
    readonly id: string,
    readonly staffUserId: string,
  ) {}
}

/** La salle ; hors du mur de son lieu, elle répond comme si elle n'existait pas. */
@QueryHandler(GetSeatingRoomQuery)
export class GetSeatingRoomHandler implements IQueryHandler<GetSeatingRoomQuery, SeatingRoomView> {
  constructor(
    private readonly walls: SeatingWalls,
    private readonly rooms: SeatingRoomReader,
    private readonly setups: SeatingSetupReader,
  ) {}

  async execute({ id, staffUserId }: GetSeatingRoomQuery): Promise<SeatingRoomView> {
    const room = await this.rooms.one(id);
    if (room === null || !(await this.walls.managesPlace(room.place, staffUserId))) {
      throw new SeatingRoomNotFoundError();
    }
    return roomView(room.toPersistence(), await this.setups.inServiceOf([id]));
  }
}
