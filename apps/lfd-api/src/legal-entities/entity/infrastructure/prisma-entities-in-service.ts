import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { EntitiesInService } from "../../channels/readings/entities-in-service.js";
import type { PrintableIdentityView } from "../../channels/readings/printable-identity.js";
import { PRINTABLE_IDENTITY_SELECT, toPrintableIdentity } from "./printable-identity.mapper.js";

/**
 * Adaptateur Prisma des entités en service : `archived_at` nul, la plus
 * ancienne d'abord (l'identifiant départage deux créations au même instant) — l'ordre que lisaient l'émetteur unique et la facturation
 * du mois.
 */
@Injectable()
export class PrismaEntitiesInService extends EntitiesInService {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(): Promise<readonly PrintableIdentityView[]> {
    const rows = await this.prisma.legalEntity.findMany({
      where: { archivedAt: null },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: PRINTABLE_IDENTITY_SELECT,
    });
    return rows.map(toPrintableIdentity);
  }
}
