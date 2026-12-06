import { companyDisplayName } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { CompanyDisplayNamesReader } from "../domain/ports/company-display-names.reader.js";

/** `CompanyDisplayNamesReader` sur `companies` : une lecture pour toutes les sociétés demandées. */
@Injectable()
export class PrismaCompanyDisplayNamesReader extends CompanyDisplayNamesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async namesOf(companyIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    if (companyIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.company.findMany({
      where: { id: { in: [...companyIds] }, archivedAt: null },
      select: { id: true, raisonSociale: true, enseigne: true },
    });
    return new Map(rows.map((row) => [row.id, companyDisplayName(row)]));
  }
}
