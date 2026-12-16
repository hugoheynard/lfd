import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { InHousePayerReader } from "../domain/ports/in-house-payer.reader.js";
import { InHousePayersReader } from "../domain/ports/in-house-payers.reader.js";

/** « Ce payeur est-il maison ? » — sa période vivante, par l'index unique partiel. */
@Injectable()
export class PrismaInHousePayerReader extends InHousePayerReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async isInHousePayer(payerId: string): Promise<boolean> {
    const row = await this.prisma.payerInHouse.findFirst({
      where: { companyId: payerId, withdrawnAt: null },
      select: { id: true },
    });
    return row !== null;
  }
}

/** Les payeurs maison d'un lot d'identifiants : leurs périodes vivantes, en une requête. */
@Injectable()
export class PrismaInHousePayersReader extends InHousePayersReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async inHouseAmong(payerIds: readonly string[]): Promise<ReadonlySet<string>> {
    if (payerIds.length === 0) {
      return new Set();
    }
    const rows = await this.prisma.payerInHouse.findMany({
      where: { companyId: { in: [...payerIds] }, withdrawnAt: null },
      select: { companyId: true },
    });
    return new Set(rows.map((row) => row.companyId));
  }
}
