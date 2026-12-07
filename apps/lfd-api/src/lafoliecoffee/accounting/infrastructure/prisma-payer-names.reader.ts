import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { PayerNamesReader, type PayerNames } from "../domain/ports/payer-names.reader.js";

/** `company.enseigne` et `company.raison_sociale`, archivées comprises : une facture émise reste à nommer. */
@Injectable()
export class PrismaPayerNamesReader extends PayerNamesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async ofCompanies(companyIds: readonly string[]): Promise<ReadonlyMap<string, PayerNames>> {
    if (companyIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.company.findMany({
      where: { id: { in: [...companyIds] } },
      select: { id: true, enseigne: true, raisonSociale: true },
    });
    return new Map(
      rows.map((row) => [row.id, { tradeName: row.enseigne, legalName: row.raisonSociale }]),
    );
  }
}
