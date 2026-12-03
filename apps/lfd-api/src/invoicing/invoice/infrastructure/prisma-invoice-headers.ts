import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { InvoiceHeaders } from "../../channels/readings/invoice-headers.js";
import type { InvoiceHeader } from "../../channels/readings/invoice-record.js";
import { INVOICE_HEADER_SELECT, invoiceHeaderOf } from "./invoice-record.rows.js";

/** Une requête par lot, par le client routé (la transaction de l'appelant s'il en a une). */
@Injectable()
export class PrismaInvoiceHeaders extends InvoiceHeaders {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async byIds(invoiceIds: readonly string[]): Promise<readonly InvoiceHeader[]> {
    if (invoiceIds.length === 0) {
      return [];
    }
    const rows = await this.prisma.invoice.findMany({
      where: { id: { in: [...new Set(invoiceIds)] } },
      select: INVOICE_HEADER_SELECT,
      orderBy: { number: "asc" },
    });
    return rows.map(invoiceHeaderOf);
  }
}
