import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { SeatingRef } from "../../channels/subjects/index.js";
import { SeatingRoom, type RoomSnapshot } from "../domain/entities/seating-room.js";
import { SeatingRoomReader } from "../domain/ports/seating-room.reader.js";
import { toRoomSnapshot } from "./seating-room.mapper.js";

@Injectable()
export class PrismaSeatingRoomReader extends SeatingRoomReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async inPlace(place: SeatingRef): Promise<readonly RoomSnapshot[]> {
    const rows = await this.prisma.seatingRoom.findMany({
      where: { placeType: place.type, placeId: place.id },
      orderBy: [{ archivedAt: { sort: "desc", nulls: "first" } }, { name: "asc" }, { id: "asc" }],
    });
    return rows.map(toRoomSnapshot);
  }

  async one(id: string): Promise<SeatingRoom | null> {
    const row = await this.prisma.seatingRoom.findUnique({ where: { id } });
    return row === null ? null : SeatingRoom.rehydrate(toRoomSnapshot(row));
  }
}
