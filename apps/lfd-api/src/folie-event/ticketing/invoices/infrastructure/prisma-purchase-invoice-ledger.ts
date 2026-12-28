import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  PurchaseInvoiceLedger,
  type IssuedPurchaseCreditNote,
  type IssuedPurchaseInvoice,
  type RefusedPurchaseInvoice,
} from "../domain/ports/purchase-invoice-ledger.js";

@Injectable()
export class PrismaPurchaseInvoiceLedger extends PurchaseInvoiceLedger {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async recordIssued({
    purchaseId,
    legalEntityId,
    eventId,
    invoiceId,
    at,
  }: IssuedPurchaseInvoice): Promise<void> {
    await this.prisma.folieEventPurchaseInvoice.create({
      data: { purchaseId, legalEntityId, eventId, invoiceId, issuedAt: at },
    });
    await this.prisma.folieEventPurchaseInvoiceRefusal.updateMany({
      where: { purchaseId, legalEntityId, resolvedAt: null },
      data: { resolvedAt: at },
    });
  }

  /** Un essai de plus : les refus du dernier remplacent les précédents. */
  async recordRefused({
    purchaseId,
    legalEntityId,
    eventId,
    reasons,
    at,
  }: RefusedPurchaseInvoice): Promise<void> {
    await this.prisma.folieEventPurchaseInvoiceRefusal.upsert({
      where: { purchaseId },
      create: {
        purchaseId,
        legalEntityId,
        eventId,
        reasons: [...reasons],
        attempts: 1,
        refusedAt: at,
      },
      update: {
        reasons: [...reasons],
        attempts: { increment: 1 },
        refusedAt: at,
        resolvedAt: null,
      },
    });
  }

  async recordCreditNote({
    creditNoteId,
    purchaseId,
    refundDecisionId,
    legalEntityId,
    at,
  }: IssuedPurchaseCreditNote): Promise<void> {
    await this.prisma.folieEventPurchaseCreditNote.create({
      data: { creditNoteId, purchaseId, refundDecisionId, legalEntityId, issuedAt: at },
    });
  }
}
