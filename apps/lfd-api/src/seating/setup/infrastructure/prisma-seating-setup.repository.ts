import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { SeatingSetup } from "../domain/entities/seating-setup.js";
import { SeatingSetupRepository } from "../domain/ports/seating-setup.repository.js";
import { toSetupColumns, toSetupSnapshot } from "./seating-setup.mapper.js";

/** `load` verrouille la ligne ; l'espace l'est déjà, donc l'index des noms ne se heurte pas. */
@Injectable()
export class PrismaSeatingSetupRepository extends SeatingSetupRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string): Promise<SeatingSetup | null> {
    await this.prisma.$queryRaw`SELECT "id" FROM "seating"."setup" WHERE "id" = ${id} FOR UPDATE`;
    const row = await this.prisma.seatingSetup.findUnique({ where: { id } });
    return row === null ? null : SeatingSetup.rehydrate(toSetupSnapshot(row));
  }

  async save(setup: SeatingSetup): Promise<void> {
    const snapshot = setup.toPersistence();
    const { id, roomId } = snapshot;
    const columns = toSetupColumns(snapshot);
    await this.prisma.seatingSetup.upsert({
      where: { id },
      update: columns,
      create: { id, roomId, ...columns },
    });
  }
}
