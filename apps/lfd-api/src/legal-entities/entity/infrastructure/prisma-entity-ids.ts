import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { EntityIds } from "../../channels/readings/entity-ids.js";

/** Adaptateur Prisma des identifiants : toute la table, la colonne `id` seule. */
@Injectable()
export class PrismaEntityIds extends EntityIds {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async all(): Promise<readonly string[]> {
    const rows = await this.prisma.legalEntity.findMany({ select: { id: true } });
    return rows.map((row) => row.id);
  }
}
