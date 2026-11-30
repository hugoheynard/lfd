import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { PayerTradeNamesReader } from "../domain/ports/payer-trade-names.reader.js";

/** Une lecture pour toute la fenêtre ; une enseigne vide (le défaut) est une absence. */
@Injectable()
export class PrismaPayerTradeNamesReader extends PayerTradeNamesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async tradeNamesOf(companyIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    if (companyIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.company.findMany({
      where: { id: { in: [...companyIds] } },
      select: { id: true, enseigne: true },
    });
    return new Map(
      rows.filter((row) => row.enseigne.trim() !== "").map((row) => [row.id, row.enseigne.trim()]),
    );
  }

  async namesOf(
    companyIds: readonly string[],
  ): Promise<
    ReadonlyMap<string, { readonly tradeName: string | null; readonly legalName: string }>
  > {
    if (companyIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.company.findMany({
      where: { id: { in: [...companyIds] } },
      select: { id: true, enseigne: true, raisonSociale: true },
    });
    return new Map(
      rows.map((row) => [
        row.id,
        {
          tradeName: row.enseigne.trim() === "" ? null : row.enseigne.trim(),
          legalName: row.raisonSociale,
        },
      ]),
    );
  }
}
