import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { OrderPayerNameReader } from "../domain/ports/order-payer-name.reader.js";
import { payerNameOf } from "./order-payer-name.js";

/**
 * Le nom du payeur de chaque commande, en une requête pour toute la liste.
 * Pas de mur `company_id` : une lecture du staff, qui couvre toutes les
 * clientèles, et qui ne rend qu'un nom.
 */
@Injectable()
export class PrismaOrderPayerNameReader extends OrderPayerNameReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async payerNamesOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    if (orderIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.order.findMany({
      where: { id: { in: [...orderIds] } },
      select: {
        id: true,
        billedCompany: { select: { raisonSociale: true } },
        company: { select: { raisonSociale: true } },
        placedBy: { select: { firstName: true, lastName: true } },
      },
    });
    const names = new Map<string, string>();
    for (const row of rows) {
      const name = payerNameOf(row);
      if (name !== null) {
        names.set(row.id, name);
      }
    }
    return names;
  }

  async payerTradeNamesOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    if (orderIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.order.findMany({
      where: { id: { in: [...orderIds] } },
      select: {
        id: true,
        billedCompany: { select: { enseigne: true } },
        company: { select: { enseigne: true } },
      },
    });
    const names = new Map<string, string>();
    for (const row of rows) {
      const tradeName = (row.billedCompany ?? row.company)?.enseigne.trim() ?? "";
      if (tradeName !== "") {
        names.set(row.id, tradeName);
      }
    }
    return names;
  }
}
