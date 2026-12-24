import type { SeatingSetupView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { SeatingRoomNotFoundError } from "../../room/domain/errors/room-errors.js";
import { SeatingRoomReader } from "../../room/domain/ports/seating-room.reader.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import { SeatingSetupReader } from "../domain/ports/seating-setup.reader.js";
import { setupView } from "./setup-view.js";

export class ListSeatingSetupsQuery {
  constructor(
    readonly roomId: string,
    readonly staffUserId: string,
  ) {}
}

/** Les mises en place d'un espace, archivées comprises ; hors du mur, l'espace n'existe pas. */
@QueryHandler(ListSeatingSetupsQuery)
export class ListSeatingSetupsHandler implements IQueryHandler<
  ListSeatingSetupsQuery,
  readonly SeatingSetupView[]
> {
  constructor(
    private readonly walls: SeatingWalls,
    private readonly rooms: SeatingRoomReader,
    private readonly setups: SeatingSetupReader,
  ) {}

  async execute({
    roomId,
    staffUserId,
  }: ListSeatingSetupsQuery): Promise<readonly SeatingSetupView[]> {
    const room = await this.rooms.one(roomId);
    if (room === null || !(await this.walls.managesPlace(room.place, staffUserId))) {
      throw new SeatingRoomNotFoundError();
    }
    return (await this.setups.ofRoom(roomId)).map(setupView);
  }
}
