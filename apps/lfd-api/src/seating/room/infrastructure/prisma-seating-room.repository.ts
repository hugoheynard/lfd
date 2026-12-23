import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { SeatingRoom } from "../domain/entities/seating-room.js";
import { SeatingRoomRepository } from "../domain/ports/seating-room.repository.js";
import { toRoomColumns, toRoomSnapshot } from "./seating-room.mapper.js";

/** `load` verrouille la ligne : deux gestes simultanés se suivent, et le second voit le premier. */
@Injectable()
export class PrismaSeatingRoomRepository extends SeatingRoomRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string): Promise<SeatingRoom | null> {
    await this.prisma.$queryRaw`SELECT "id" FROM "seating"."room" WHERE "id" = ${id} FOR UPDATE`;
    const row = await this.prisma.seatingRoom.findUnique({ where: { id } });
    return row === null ? null : SeatingRoom.rehydrate(toRoomSnapshot(row));
  }

  async save(room: SeatingRoom): Promise<void> {
    const snapshot = room.toPersistence();
    const { id, place } = snapshot;
    const columns = toRoomColumns(snapshot);
    await this.prisma.seatingRoom.upsert({
      where: { id },
      update: columns,
      create: { id, placeType: place.type, placeId: place.id, ...columns },
    });
  }
}
