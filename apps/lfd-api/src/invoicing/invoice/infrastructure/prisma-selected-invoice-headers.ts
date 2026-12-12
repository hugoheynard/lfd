import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { InvoiceHeader } from "../../channels/readings/invoice-record.js";
import {
  SelectedInvoiceHeaders,
  type InvoiceHeaderSelection,
} from "../../channels/readings/selected-invoice-headers.js";
import { INVOICE_HEADER_SELECT, invoiceHeaderOf } from "./invoice-record.rows.js";

/** Un jour (`DATE`) tel que Prisma le compare : minuit UTC. */
function dayColumn(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

/** Une requête, bornée par les identifiants de l'appelant. */
@Injectable()
export class PrismaSelectedInvoiceHeaders extends SelectedInvoiceHeaders {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async select(selection: InvoiceHeaderSelection): Promise<readonly InvoiceHeader[]> {
    if (selection.amongIds.length === 0 || selection.correcting?.length === 0) {
      return [];
    }
    const rows = await this.prisma.invoice.findMany({
      where: {
        id: { in: [...new Set(selection.amongIds)] },
        type: selection.type,
        ...(selection.legalEntityId === undefined
          ? {}
          : { legalEntityId: selection.legalEntityId }),
        ...(selection.payerRef === undefined ? {} : { payerCompanyId: selection.payerRef }),
        ...(selection.correcting === undefined
          ? {}
          : { correctsInvoiceId: { in: [...selection.correcting] } }),
        issuedOn: {
          ...(selection.issuedFrom === undefined ? {} : { gte: dayColumn(selection.issuedFrom) }),
          ...(selection.issuedTo === undefined ? {} : { lte: dayColumn(selection.issuedTo) }),
        },
      },
      select: INVOICE_HEADER_SELECT,
      orderBy: [{ issuedOn: "desc" }, { number: "desc" }],
    });
    return rows.map(invoiceHeaderOf);
  }
}
