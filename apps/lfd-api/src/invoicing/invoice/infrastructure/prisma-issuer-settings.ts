import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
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
    // L'une après l'autre : dans une transaction, elles partagent une connexion.
    const issuers = await this.prisma.invoiceIssuer.findMany({
      where: { legalEntityId: { in: ids } },
    });
    const issued = await this.prisma.invoice.findMany({
      where: { legalEntityId: { in: ids } },
      distinct: ["legalEntityId"],
      select: { legalEntityId: true },
    });
    const issuedBy = new Set(issued.map((row) => row.legalEntityId));
    return issuers.map((row) => ({ ...row, invoicesIssued: issuedBy.has(row.legalEntityId) }));
  }
}
