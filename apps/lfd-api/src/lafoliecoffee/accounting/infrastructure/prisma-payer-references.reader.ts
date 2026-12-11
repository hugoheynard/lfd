import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { PayerReferencesReader } from "../domain/ports/payer-references.reader.js";

@Injectable()
export class PrismaPayerReferencesReader extends PayerReferencesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async ofCompanies(companyIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    if (companyIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.company.findMany({
      where: { id: { in: [...companyIds] } },
      select: { id: true, reference: true },
    });
    return new Map(rows.map((row) => [row.id, row.reference]));
  }
}
