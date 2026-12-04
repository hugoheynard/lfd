import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  InvoiceTransferSettlements,
  type InvoiceTransferSettlement,
} from "../../channels/readings/invoice-transfer-settlements.js";

const SETTLEMENT_SELECT = { invoiceId: true, bankTransferRef: true, settledAt: true } as const;

/** Le registre des règlements par virement, une requête par lot. */
@Injectable()
export class PrismaInvoiceTransferSettlements extends InvoiceTransferSettlements {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(invoiceIds: readonly string[]): Promise<ReadonlyMap<string, InvoiceTransferSettlement>> {
    if (invoiceIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.invoiceTransferSettlement.findMany({
      where: { invoiceId: { in: [...new Set(invoiceIds)] } },
      select: SETTLEMENT_SELECT,
    });
    return new Map(rows.map((row) => [row.invoiceId, row]));
  }

  async since(since: Date): Promise<readonly InvoiceTransferSettlement[]> {
    return this.prisma.invoiceTransferSettlement.findMany({
      where: { settledAt: { gte: since } },
      select: SETTLEMENT_SELECT,
      orderBy: [{ settledAt: "asc" }, { invoiceId: "asc" }],
    });
  }
}
