import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { InvoiceHeader } from "../../channels/readings/invoice-record.js";
import { IssuedCreditNotes } from "../../channels/readings/issued-credit-notes.js";
import { INVOICE_HEADER_SELECT, invoiceHeaderOf } from "./invoice-record.rows.js";

/** `381` : un avoir (UNTDID 1001). */
const CREDIT_NOTE = "381";

/** Bornée sur `issued_on` (`DATE`, déjà un jour local) : une requête. */
@Injectable()
export class PrismaIssuedCreditNotes extends IssuedCreditNotes {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async issuedBetween(fromDay: string, toDay: string): Promise<readonly InvoiceHeader[]> {
    const rows = await this.prisma.invoice.findMany({
      where: {
        type: CREDIT_NOTE,
        issuedOn: {
          gte: new Date(`${fromDay}T00:00:00.000Z`),
          lte: new Date(`${toDay}T00:00:00.000Z`),
        },
      },
      select: INVOICE_HEADER_SELECT,
      orderBy: [{ issuedOn: "asc" }, { number: "asc" }],
    });
    return rows.map(invoiceHeaderOf);
  }
}
