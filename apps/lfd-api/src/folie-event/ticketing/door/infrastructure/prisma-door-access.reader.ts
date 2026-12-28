import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { DoorAccess } from "../domain/door-access.js";
import { DoorAccessReader } from "../domain/ports/door-access.reader.js";
import { toDoorAccess } from "./door-access.mapper.js";

@Injectable()
export class PrismaDoorAccessReader extends DoorAccessReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listOf(sessionId: string, legalEntityId: string): Promise<readonly DoorAccess[]> {
    const rows = await this.prisma.folieEventDoorAccess.findMany({
      where: { sessionId, legalEntityId },
      orderBy: { id: "desc" },
    });
    return rows.map(toDoorAccess);
  }

  async byId(id: string): Promise<DoorAccess | null> {
    const row = await this.prisma.folieEventDoorAccess.findUnique({ where: { id } });
    return row === null ? null : toDoorAccess(row);
  }
}
