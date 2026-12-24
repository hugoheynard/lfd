import { Injectable } from "@nestjs/common";

import type { SeatingSubject } from "../../channels/subjects/index.js";
import type { SeatingRoom } from "../../room/domain/entities/seating-room.js";
import { SeatingRoomNotFoundError } from "../../room/domain/errors/room-errors.js";
import { SeatingRoomReader } from "../../room/domain/ports/seating-room.reader.js";
import type { SetupSnapshot } from "../../setup/domain/entities/seating-setup.js";
import { SeatingSetupNotFoundError } from "../../setup/domain/errors/setup-errors.js";
import { SeatingSetupReader } from "../../setup/domain/ports/seating-setup.reader.js";
import type { TableLayout } from "../../shared/domain/table-layout.js";
import type { SpaceToPlace } from "../domain/entities/plan-floor.js";

/** Un espace du lieu, prêt à entrer dans un plan. */
export interface RoomCopy {
  readonly space: Omit<SpaceToPlace, "xCm" | "yCm">;
  readonly tables: readonly TableLayout[];
}

type InPlace = Pick<SeatingSubject, "place">;

/** Tous les gestes qui copient un espace ou une mise en place le font sous la même règle. */
@Injectable()
export class RoomCopier {
  constructor(
    private readonly rooms: SeatingRoomReader,
    private readonly setups: SeatingSetupReader,
  ) {}

  /**
   * @param setupId `null` : sans table.
   * @throws {SeatingRoomNotFoundError} inconnu, ou d'un autre lieu que celui de la soirée.
   * @throws {SeatingSetupNotFoundError} inconnue, ou d'un autre espace.
   * @throws {ArchivedRoomError}
   * @throws {ArchivedSetupError}
   */
  async copy(roomId: string, setupId: string | null, subject: InPlace): Promise<RoomCopy> {
    const room = await this.roomOf(roomId, subject);
    if (room === null) {
      throw new SeatingRoomNotFoundError();
    }
    const setup = setupId === null ? null : await this.setupOf(setupId);
    const { drawing, tables } = room.copyWith(setup);
    const { name, widthCm, lengthCm, doors, partitions, blocks } = drawing;
    return {
      space: { name, roomId, setupId, widthCm, lengthCm, doors, partitions, blocks },
      tables,
    };
  }

  /**
   * Une mise en place seule, pour un espace déjà dans le plan.
   *
   * @throws {SeatingSetupNotFoundError} inconnue, ou d'un autre lieu que celui de la soirée.
   * @throws {ArchivedRoomError}
   * @throws {ArchivedSetupError}
   */
  async copySetup(setupId: string, subject: InPlace): Promise<SetupSnapshot> {
    const setup = await this.setupOf(setupId);
    const room = await this.roomOf(setup.roomId, subject);
    if (room === null) {
      throw new SeatingSetupNotFoundError();
    }
    return { ...setup, tables: room.copyWith(setup).tables };
  }

  private async setupOf(id: string): Promise<SetupSnapshot> {
    const setup = await this.setups.one(id);
    if (setup === null) {
      throw new SeatingSetupNotFoundError();
    }
    return setup;
  }

  private async roomOf(id: string, { place }: InPlace): Promise<SeatingRoom | null> {
    const room = await this.rooms.one(id);
    return room !== null && room.place.type === place?.type && room.place.id === place.id
      ? room
      : null;
  }
}
