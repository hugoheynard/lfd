import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { EntityYearInvoices } from "../../channels/readings/entity-year-invoices.js";
import type { InvoiceRecord } from "../../channels/readings/invoice-record.js";
import { INVOICE_RECORD_INCLUDE, invoiceRecordOf } from "./invoice-record.rows.js";

/** Une requête, dans l'ordre des rangs. */
@Injectable()
export class PrismaEntityYearInvoices extends EntityYearInvoices {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(legalEntityId: string, year: number): Promise<readonly InvoiceRecord[]> {
    const rows = await this.prisma.invoice.findMany({
      where: { legalEntityId, year },
      include: INVOICE_RECORD_INCLUDE,
      orderBy: { rank: "asc" },
    });
    return rows.map(invoiceRecordOf);
  }
}
