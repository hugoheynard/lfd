import { Injectable } from "@nestjs/common";

import type { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { OrderRhythmReader, type OrderedDay } from "../domain/ports/order-rhythm.reader.js";

/** Une commande vivante d'un compte encore ouvert : ni brouillon, ni annulée. */
function liveCompanyOrders(): Prisma.OrderWhereInput {
  return {
    status: { notIn: ["draft", "cancelled"] },
    companyId: { not: null },
    company: { archivedAt: null },
  };
}

const asDate = (day: string): Date => new Date(`${day}T00:00:00.000Z`);

/**
 * Deux lectures, sans N + 1 : les couples (compte, jour) DISTINCTS de la
 * fenêtre avec le nom du compte, puis les comptes servis le jour visé.
 */
@Injectable()
export class PrismaOrderRhythmReader extends OrderRhythmReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async orderedDaysBetween(from: string, to: string): Promise<readonly OrderedDay[]> {
    const rows = await this.prisma.order.findMany({
      where: {
        ...liveCompanyOrders(),
        requestedDeliveryDate: { gte: asDate(from), lte: asDate(to) },
      },
      distinct: ["companyId", "requestedDeliveryDate"],
      select: {
        companyId: true,
        requestedDeliveryDate: true,
        company: { select: { reference: true, raisonSociale: true, enseigne: true } },
      },
    });
    return rows.flatMap((row) =>
      row.companyId === null || row.company === null || row.requestedDeliveryDate === null
        ? []
        : [
            {
              companyId: row.companyId,
              reference: row.company.reference,
              name: row.company.enseigne !== "" ? row.company.enseigne : row.company.raisonSociale,
              day: row.requestedDeliveryDate.toISOString().slice(0, 10),
            },
          ],
    );
  }

  async companiesOrderedFor(day: string): Promise<ReadonlySet<string>> {
    const rows = await this.prisma.order.findMany({
      where: { ...liveCompanyOrders(), requestedDeliveryDate: asDate(day) },
      distinct: ["companyId"],
      select: { companyId: true },
    });
    return new Set(rows.flatMap((row) => (row.companyId === null ? [] : [row.companyId])));
  }
}
