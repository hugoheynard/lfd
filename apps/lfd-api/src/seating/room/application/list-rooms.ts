import type { SeatingRoomView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { SeatingRef } from "../../channels/subjects/index.js";
import { SeatingSetupReader } from "../../setup/domain/ports/seating-setup.reader.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import { SeatingRoomReader } from "../domain/ports/seating-room.reader.js";
import { roomView } from "./room-view.js";

export class ListSeatingRoomsQuery {
  constructor(
    readonly place: SeatingRef,
    readonly staffUserId: string,
  ) {}
}

@QueryHandler(ListSeatingRoomsQuery)
export class ListSeatingRoomsHandler implements IQueryHandler<
  ListSeatingRoomsQuery,
  readonly SeatingRoomView[]
> {
  constructor(
    private readonly walls: SeatingWalls,
    private readonly rooms: SeatingRoomReader,
    private readonly setups: SeatingSetupReader,
  ) {}

  async execute({
    place,
    staffUserId,
  }: ListSeatingRoomsQuery): Promise<readonly SeatingRoomView[]> {
    await this.walls.assertPlace(place, staffUserId);
    const rooms = await this.rooms.inPlace(place);
    const inService = await this.setups.inServiceOf(rooms.map(({ id }) => id));
    return rooms.map((room) => roomView(room, inService));
  }
}
