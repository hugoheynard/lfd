import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  InvoiceRefusalsReader,
  type InvoiceRefusalRow,
} from "../domain/ports/invoice-refusals.reader.js";

@Injectable()
export class PrismaInvoiceRefusalsReader extends InvoiceRefusalsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async ofEvent(legalEntityId: string, eventId: string): Promise<readonly InvoiceRefusalRow[]> {
    const rows = await this.prisma.folieEventPurchaseInvoiceRefusal.findMany({
      where: { legalEntityId, eventId, resolvedAt: null },
      orderBy: [{ refusedAt: "asc" }, { purchaseId: "asc" }],
      include: { purchase: { select: { name: true, totalCents: true, paidAt: true } } },
    });
    return rows.map((row) => ({
      purchaseId: row.purchaseId,
      buyerName: row.purchase.name,
      totalCents: row.purchase.totalCents,
      paidAt: row.purchase.paidAt,
      reasons: row.reasons,
      attempts: row.attempts,
      refusedAt: row.refusedAt,
    }));
  }
}
