import { Injectable } from "@nestjs/common";

import type { SeatingSubject } from "../../channels/subjects/index.js";
import { SeatingRoomNotFoundError } from "../../room/domain/errors/room-errors.js";
import { SeatingRoomReader } from "../../room/domain/ports/seating-room.reader.js";
import type { TableLayout } from "../../shared/domain/table-layout.js";
import type { SpaceToPlace } from "../domain/entities/plan-floor.js";

/** Un espace du lieu, prêt à entrer dans un plan. */
export interface RoomCopy {
  readonly space: Omit<SpaceToPlace, "xCm" | "yCm">;
  readonly tables: readonly TableLayout[];
}

/** Ouvrir un plan et y ajouter un espace prennent la même copie, sous la même règle. */
@Injectable()
export class RoomCopier {
  constructor(private readonly rooms: SeatingRoomReader) {}

  /**
   * @throws {SeatingRoomNotFoundError} inconnu, ou d'un autre lieu que celui de la soirée.
   * @throws {ArchivedRoomError}
   */
  async copy(roomId: string, { place }: Pick<SeatingSubject, "place">): Promise<RoomCopy> {
    const room = await this.rooms.one(roomId);
    if (room === null || room.place.type !== place?.type || room.place.id !== place.id) {
      throw new SeatingRoomNotFoundError();
    }
    const { name, widthCm, lengthCm, doors, partitions, blocks, tables } = room.drawingToCopy();
    return { space: { name, roomId, widthCm, lengthCm, doors, partitions, blocks }, tables };
  }
}
