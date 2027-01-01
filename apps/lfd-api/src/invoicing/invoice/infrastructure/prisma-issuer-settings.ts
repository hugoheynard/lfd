import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { readPace } from "../../../platform/database/read-pace.js";
import {
  IssuerSettings,
  type IssuerSettingsRecord,
} from "../../channels/readings/issuer-settings.js";

/** Deux requêtes par lot : les réglages, et les sociétés qui ont déjà émis. */
@Injectable()
export class PrismaIssuerSettings extends IssuerSettings {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(legalEntityIds: readonly string[]): Promise<readonly IssuerSettingsRecord[]> {
    const ids = [...new Set(legalEntityIds)];
    if (ids.length === 0) {
      return [];
    }
    const start = readPace();
    const [issuers, issued] = await Promise.all([
      start(() => this.prisma.invoiceIssuer.findMany({ where: { legalEntityId: { in: ids } } })),
      start(() =>
        this.prisma.invoice.findMany({
          where: { legalEntityId: { in: ids } },
          distinct: ["legalEntityId"],
          select: { legalEntityId: true },
        }),
      ),
    ]);
    const issuedBy = new Set(issued.map((row) => row.legalEntityId));
    return issuers.map((row) => ({ ...row, invoicesIssued: issuedBy.has(row.legalEntityId) }));
  }
}
