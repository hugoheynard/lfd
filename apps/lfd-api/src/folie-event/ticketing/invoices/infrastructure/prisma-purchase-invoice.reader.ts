import { Injectable } from "@nestjs/common";

import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { refundReasonOf } from "../domain/credit-note-reasons.js";
import {
  PurchaseInvoiceReader,
  type UncreditedRefund,
} from "../domain/ports/purchase-invoice.reader.js";

@Injectable()
export class PrismaPurchaseInvoiceReader extends PurchaseInvoiceReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async invoiceOf(purchaseId: string, legalEntityId: string): Promise<string | null> {
    const found = await this.prisma.folieEventPurchaseInvoice.findFirst({
      where: { purchaseId, legalEntityId },
      select: { invoiceId: true },
    });
    return found?.invoiceId ?? null;
  }

  async uncreditedRefunds(
    purchaseId: string,
    legalEntityId: string,
  ): Promise<readonly UncreditedRefund[]> {
    const decisions = await this.prisma.folieEventRefundDecision.findMany({
      where: { purchaseId, legalEntityId, creditNote: null },
      orderBy: [{ decidedAt: "asc" }, { id: "asc" }],
      select: { id: true, reason: true, lines: { select: { amountCents: true } } },
    });
    return decisions
      .map(({ id, reason, lines }) => {
        const known = refundReasonOf(reason);
        if (known === null) {
          throw new CorruptedRecordError("folie_event.refund_decision.reason");
        }
        const amountCents = lines.reduce((sum, line) => sum + line.amountCents, 0);
        return { decisionId: id, reason: known, amountCents };
      })
      .filter(({ amountCents }) => amountCents > 0);
  }
}
