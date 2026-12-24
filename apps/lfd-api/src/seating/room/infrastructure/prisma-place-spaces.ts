import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { PlaceSpaces, type PlaceSpace } from "../../channels/places/index.js";

@Injectable()
export class PrismaPlaceSpaces extends PlaceSpaces {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async in(placeType: string, placeIds: readonly string[]): Promise<readonly PlaceSpace[]> {
    if (placeIds.length === 0) {
      return [];
    }
    const rows = await this.prisma.seatingRoom.findMany({
      where: { placeType, placeId: { in: [...placeIds] } },
      select: { id: true, placeId: true, name: true, maxAttendance: true, archivedAt: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
    return rows.map(({ archivedAt, ...space }) => ({ ...space, archived: archivedAt !== null }));
  }
}
