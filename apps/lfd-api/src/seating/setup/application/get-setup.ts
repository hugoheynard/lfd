import type { SeatingSetupView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { SeatingRoomReader } from "../../room/domain/ports/seating-room.reader.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import { SeatingSetupNotFoundError } from "../domain/errors/setup-errors.js";
import { SeatingSetupReader } from "../domain/ports/seating-setup.reader.js";
import { setupView } from "./setup-view.js";

export class GetSeatingSetupQuery {
  constructor(
    readonly id: string,
    readonly staffUserId: string,
  ) {}
}

/** La mise en place ; hors du mur de son lieu, elle répond comme si elle n'existait pas. */
@QueryHandler(GetSeatingSetupQuery)
export class GetSeatingSetupHandler implements IQueryHandler<
  GetSeatingSetupQuery,
  SeatingSetupView
> {
  constructor(
    private readonly walls: SeatingWalls,
    private readonly rooms: SeatingRoomReader,
    private readonly setups: SeatingSetupReader,
  ) {}

  async execute({ id, staffUserId }: GetSeatingSetupQuery): Promise<SeatingSetupView> {
    const setup = await this.setups.one(id);
    const room = setup === null ? null : await this.rooms.one(setup.roomId);
    if (
      setup === null ||
      room === null ||
      !(await this.walls.managesPlace(room.place, staffUserId))
    ) {
      throw new SeatingSetupNotFoundError();
    }
    return setupView(setup);
  }
}
