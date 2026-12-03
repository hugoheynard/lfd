import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { InvoiceRecap } from "../../channels/readings/invoice-recap.js";
import type { InvoiceRecord } from "../../channels/readings/invoice-record.js";
import { INVOICE_RECORD_INCLUDE, invoiceRecordOf } from "./invoice-record.rows.js";

/** Les pièces d'une période d'émission, en une requête. */
@Injectable()
export class PrismaInvoiceRecap extends InvoiceRecap {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async issuedBetween(fromDay: string, toDay: string): Promise<readonly InvoiceRecord[]> {
    const rows = await this.prisma.invoice.findMany({
      where: { issuedOn: { gte: new Date(fromDay), lt: new Date(toDay) } },
      include: INVOICE_RECORD_INCLUDE,
      orderBy: [{ issuedOn: "asc" }, { number: "asc" }],
    });
    return rows.map(invoiceRecordOf);
  }
}
