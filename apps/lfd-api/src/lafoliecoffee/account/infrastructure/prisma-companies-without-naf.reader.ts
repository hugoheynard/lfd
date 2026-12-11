import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { CompaniesWithoutNafReader } from "../domain/ports/companies-without-naf.reader.js";

@Injectable()
export class PrismaCompaniesWithoutNafReader extends CompaniesWithoutNafReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async ids(): Promise<readonly string[]> {
    const rows = await this.prisma.company.findMany({
      where: { archivedAt: null, nafCode: "", siret: { not: "" } },
      select: { id: true },
      orderBy: { id: "asc" },
    });
    return rows.map((row) => row.id);
  }
}
