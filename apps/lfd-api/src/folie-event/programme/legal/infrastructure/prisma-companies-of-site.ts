import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { CompaniesOfSite } from "../domain/ports/companies-of-site.js";

@Injectable()
export class PrismaCompaniesOfSite extends CompaniesOfSite {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async ids(): Promise<readonly string[]> {
    const rows = await this.prisma.folieEventCompanyAccess.findMany({
      where: { revokedAt: null },
      distinct: ["legalEntityId"],
      select: { legalEntityId: true },
    });
    return rows.map(({ legalEntityId }) => legalEntityId);
  }
}
