import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { InvoiceDownloadLog, type InvoiceDownload } from "../domain/ports/invoice-download-log.js";

/** Écrit dans la transaction courante quand il y en a une (`PrismaService` la porte). */
@Injectable()
export class PrismaInvoiceDownloadLog extends InvoiceDownloadLog {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async record(downloads: readonly InvoiceDownload[]): Promise<void> {
    await this.prisma.invoiceDocumentDownload.createMany({
      data: downloads.map((download) => ({
        id: download.id,
        invoiceId: download.invoiceId,
        downloadedByStaffId: download.staffId,
        downloadedAt: download.at,
      })),
    });
  }
}
