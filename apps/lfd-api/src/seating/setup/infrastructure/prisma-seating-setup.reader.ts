import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { SetupSnapshot } from "../domain/entities/seating-setup.js";
import { SeatingSetupReader } from "../domain/ports/seating-setup.reader.js";
import { toSetupSnapshot } from "./seating-setup.mapper.js";

@Injectable()
export class PrismaSeatingSetupReader extends SeatingSetupReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async ofRoom(roomId: string): Promise<readonly SetupSnapshot[]> {
    const rows = await this.prisma.seatingSetup.findMany({
      where: { roomId },
      orderBy: [{ archivedAt: { sort: "desc", nulls: "first" } }, { name: "asc" }, { id: "asc" }],
    });
    return rows.map(toSetupSnapshot);
  }

  async inServiceOf(roomIds: readonly string[]): Promise<readonly SetupSnapshot[]> {
    if (roomIds.length === 0) {
      return [];
    }
    const rows = await this.prisma.seatingSetup.findMany({
      where: { roomId: { in: [...roomIds] }, archivedAt: null },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
    return rows.map(toSetupSnapshot);
  }

  async one(id: string): Promise<SetupSnapshot | null> {
    const row = await this.prisma.seatingSetup.findUnique({ where: { id } });
    return row === null ? null : toSetupSnapshot(row);
  }
}
