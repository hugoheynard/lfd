import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  type InvoiceNoticeHold,
  InvoiceNoticeHoldReader,
  type InvoiceNoticeSendRequest,
  type SingleInvoiceNoticeSendRequest,
} from "../domain/ports/invoice-notice-holds.js";

/**
 * Les retenues de l'e-mail « Votre facture », dans `public.invoice_notice_hold`
 * — écrites et lues par la comptabilité seule (§ 14.5). Une seule classe pour
 * les cinq ports : ils partagent la table, et chacun n'expose que son geste.
 *
 * Toutes les écritures sont conditionnées en base (`sent_at IS NULL`) : une
 * retenue envoyée ne redevient jamais « à envoyer ».
 */
@Injectable()
export class PrismaInvoiceNoticeHolds extends InvoiceNoticeHoldReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async hold(hold: InvoiceNoticeHold): Promise<void> {
    await this.prisma.invoiceNoticeHold.createMany({ data: [hold], skipDuplicates: true });
  }

  async requestSend(request: InvoiceNoticeSendRequest): Promise<readonly string[]> {
    const rows = await this.prisma.invoiceNoticeHold.updateManyAndReturn({
      where: {
        legalEntityId: request.legalEntityId,
        periodClosesAt: request.periodClosesAt,
        sentAt: null,
      },
      data: { sendRequestedAt: request.at, sendRequestedBy: request.staffUserId },
      select: { invoiceId: true },
    });
    return rows.map((row) => row.invoiceId).sort();
  }

  async requestSendOf(request: SingleInvoiceNoticeSendRequest): Promise<boolean> {
    const { count } = await this.prisma.invoiceNoticeHold.updateMany({
      where: { invoiceId: request.invoiceId, sentAt: null },
      data: { sendRequestedAt: request.at, sendRequestedBy: request.staffUserId },
    });
    return count > 0;
  }

  async markSent(invoiceId: string, at: Date): Promise<void> {
    await this.prisma.invoiceNoticeHold.updateMany({
      where: { invoiceId, sentAt: null },
      data: { sentAt: at },
    });
  }

  async isUnsent(invoiceId: string): Promise<boolean> {
    const row = await this.prisma.invoiceNoticeHold.findFirst({
      where: { invoiceId, sentAt: null },
      select: { invoiceId: true },
    });
    return row !== null;
  }
}
