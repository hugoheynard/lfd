import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  CompanyAccessReader,
  type ManagedCompanies,
} from "../domain/ports/company-access.reader.js";

/** Les accès en vigueur, regroupés par personne. */
@Injectable()
export class PrismaCompanyAccessReader extends CompanyAccessReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async all(): Promise<readonly ManagedCompanies[]> {
    const rows = await this.prisma.folieEventCompanyAccess.findMany({
      where: { revokedAt: null },
      orderBy: [{ staffUserId: "asc" }, { legalEntityId: "asc" }],
      select: { staffUserId: true, legalEntityId: true },
    });
    const byPerson = new Map<string, string[]>();
    for (const row of rows) {
      byPerson.set(row.staffUserId, [...(byPerson.get(row.staffUserId) ?? []), row.legalEntityId]);
    }
    return [...byPerson].map(([staffUserId, companyIds]) => ({ staffUserId, companyIds }));
  }
}
