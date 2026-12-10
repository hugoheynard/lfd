import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { SiretHolderReader, type SiretHolder } from "../domain/ports/siret-holder.reader.js";

/** La même règle que l'index `companies_siret_unique_when_known` : un compte supprimé ne compte pas. */
@Injectable()
export class PrismaSiretHolderReader extends SiretHolderReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async activeHolderOtherThan(siret: string, exceptCompanyId: string): Promise<SiretHolder | null> {
    const row = await this.prisma.company.findFirst({
      where: { siret, archivedAt: null, id: { not: exceptCompanyId } },
      select: { reference: true, enseigne: true, raisonSociale: true },
    });
    if (row === null) {
      return null;
    }
    return {
      reference: row.reference,
      name: row.enseigne !== "" ? row.enseigne : row.raisonSociale,
    };
  }
}
