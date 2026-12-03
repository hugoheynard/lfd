import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  InvoiceDownloads,
  type InvoiceDownloadEntry,
} from "../../channels/readings/invoice-downloads.js";

/** Une requête pour toutes les pièces d'une vue. */
@Injectable()
export class PrismaInvoiceDownloads extends InvoiceDownloads {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async ofInvoices(
    invoiceIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly InvoiceDownloadEntry[]>> {
    const rows = await this.prisma.invoiceDocumentDownload.findMany({
      where: { invoiceId: { in: [...invoiceIds] } },
      select: { invoiceId: true, downloadedByStaffId: true, downloadedAt: true },
      orderBy: [{ downloadedAt: "desc" }, { id: "desc" }],
    });
    const byInvoice = new Map<string, InvoiceDownloadEntry[]>();
    for (const row of rows) {
      const entries = byInvoice.get(row.invoiceId) ?? [];
      entries.push({ staffId: row.downloadedByStaffId, at: row.downloadedAt });
      byInvoice.set(row.invoiceId, entries);
    }
    return byInvoice;
  }
}
