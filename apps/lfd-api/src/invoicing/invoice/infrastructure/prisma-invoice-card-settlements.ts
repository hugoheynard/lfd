import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  InvoiceCardSettlements,
  type InvoiceCardSettlementRecord,
} from "../../channels/readings/invoice-card-settlements.js";

/** Le registre des règlements par carte, une requête par lot. */
@Injectable()
export class PrismaInvoiceCardSettlements extends InvoiceCardSettlements {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(
    invoiceIds: readonly string[],
  ): Promise<ReadonlyMap<string, InvoiceCardSettlementRecord>> {
    if (invoiceIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.invoiceCardSettlement.findMany({
      where: { invoiceId: { in: [...new Set(invoiceIds)] } },
      select: {
        invoiceId: true,
        cardPaymentId: true,
        amountCents: true,
        refundedCents: true,
        settledAt: true,
      },
    });
    return new Map(rows.map((row) => [row.invoiceId, row]));
  }
}
