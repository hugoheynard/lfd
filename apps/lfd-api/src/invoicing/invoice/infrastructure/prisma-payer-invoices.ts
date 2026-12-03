import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { InvoiceRecord } from "../../channels/readings/invoice-record.js";
import { PayerInvoices, type PayerInvoicesQuery } from "../../channels/readings/payer-invoices.js";
import { INVOICE_RECORD_INCLUDE, invoiceRecordOf } from "./invoice-record.rows.js";

/** « Payeur OU ajoutée », et la sélection : une requête. */
@Injectable()
export class PrismaPayerInvoices extends PayerInvoices {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(query: PayerInvoicesQuery): Promise<readonly InvoiceRecord[]> {
    const rows = await this.prisma.invoice.findMany({
      where: {
        ...(query.onlyIds === undefined ? {} : { id: { in: [...query.onlyIds] } }),
        OR: [{ payerCompanyId: query.payerRef }, { id: { in: [...query.alsoIds] } }],
      },
      include: INVOICE_RECORD_INCLUDE,
      orderBy: [{ year: "asc" }, { rank: "asc" }],
    });
    return rows.map(invoiceRecordOf);
  }
}
