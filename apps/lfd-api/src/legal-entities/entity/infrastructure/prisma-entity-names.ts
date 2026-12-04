import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { EntityNames } from "../../channels/readings/entity-names.js";

/** Adaptateur Prisma des noms : une requête par lot, le nom seul. */
@Injectable()
export class PrismaEntityNames extends EntityNames {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async namesOf(legalEntityIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    if (legalEntityIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.legalEntity.findMany({
      where: { id: { in: [...new Set(legalEntityIds)] } },
      select: { id: true, name: true },
    });
    return new Map(rows.map((row) => [row.id, row.name]));
  }
}
