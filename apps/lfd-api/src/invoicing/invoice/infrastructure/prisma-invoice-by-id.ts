import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { InvoiceById } from "../../channels/readings/invoice-by-id.js";
import type { InvoiceRecord } from "../../channels/readings/invoice-record.js";
import { INVOICE_RECORD_INCLUDE, invoiceRecordOf } from "./invoice-record.rows.js";

/** Le corps entier, pièces citées comprises : une requête, par le client routé. */
@Injectable()
export class PrismaInvoiceById extends InvoiceById {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async byId(invoiceId: string): Promise<InvoiceRecord | null> {
    const row = await this.prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: INVOICE_RECORD_INCLUDE,
    });
    return row === null ? null : invoiceRecordOf(row);
  }

  async byIds(invoiceIds: readonly string[]): Promise<readonly InvoiceRecord[]> {
    if (invoiceIds.length === 0) {
      return [];
    }
    const rows = await this.prisma.invoice.findMany({
      where: { id: { in: [...new Set(invoiceIds)] } },
      include: INVOICE_RECORD_INCLUDE,
      orderBy: [{ year: "asc" }, { rank: "asc" }],
    });
    return rows.map(invoiceRecordOf);
  }
}
